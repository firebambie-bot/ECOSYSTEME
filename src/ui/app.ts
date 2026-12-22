import './style.css';
import type { Action, Settings, TimedAction } from '../engine/index.ts';
import { DEFAULT_SETTINGS, TICKS_PER_SECOND } from '../engine/index.ts';
import type { Genes } from '../engine/index.ts';
import { decodeFile, encodeFile } from '../share/file.ts';
import { LinkError, canonical, canonicalSettings, decodeLink, encodeLink } from '../share/link.ts';
import type { Frame, Reply, Request, Specimen } from '../sim/protocol.ts';
import { Field, STRIDE } from '../sim/protocol.ts';
import { Camera } from '../view/camera.ts';
import { Portrait } from '../view/portrait.ts';
import type { Ring } from '../view/renderer.ts';
import { Renderer } from '../view/renderer.ts';
import { Charts, formatTime } from './charts.ts';
import type { Key } from './i18n.ts';
import { formatNumber, t, toggleLanguage, translatePage } from './i18n.ts';
import { GENES, latinName } from './species.ts';

const SPEEDS = [1, 2, 5, 20];
/** Beyond this replay time, the file is the better way to share. */
const LONG_REPLAY = 30;
const FOOD_RADIUS = 120, DROUGHT_SECONDS = 30, SPECIES_COUNT = 25;

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const pressed = (el: HTMLElement, on: boolean): void => el.setAttribute('aria-pressed', String(on));

const canvas = $<HTMLCanvasElement>('world');
const camera = new Camera();
const charts = new Charts($('plots'));
const worker = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
const send = (request: Request, transfer: Transferable[] = []): void => worker.postMessage(request, transfer);

let renderer: Renderer;
try {
  renderer = new Renderer(canvas);
} catch (error) {
  translatePage();
  say('noWebgl', {}, 0);
  throw error;
}
const specimenPortrait = new Portrait($<HTMLCanvasElement>('specimen-portrait'));
const ancestorsPortrait = new Portrait($<HTMLCanvasElement>('ancestors-portrait'));
const speciesPortrait = new Portrait($<HTMLCanvasElement>('species-portrait'));

// --- The film: frames computed ahead by the worker, played back smoothly ----

let playing = true, speed = 2;
let shown: Frame | null = null, ready: Frame | null = null, waiting = false;
/** How far we are between the start and the end of the frame shown. */
let blend = 0;
/** Drawing time, which stops with the world. */
let time = 0;
/** Frames asked before the current world existed are ignored. */
let live = false;
let settings: Settings = { ...DEFAULT_SETTINGS };

function ask(ticks: number, recycle: Frame | null = null): void {
  waiting = true;
  send({ type: 'advance', ticks, recycle }, recycle ? [recycle.creatures.buffer, recycle.plants.buffer] : []);
}

/** Ticks to run for a refresh while paused, or null; then whether it is on its way. */
let wanted: number | null = null, landing = false;
function refresh(ticks: number): void {
  if (!playing) wanted = Math.max(wanted ?? 0, ticks);
}

const batch = (): number => Math.max(1, Math.round((speed * TICKS_PER_SECOND) / 60));

function display(frame: Frame): void {
  shown = frame;
  $('herbivores').textContent = formatNumber(frame.herbivores);
  $('carnivores').textContent = formatNumber(frame.carnivores);
  $('elapsed').textContent = formatTime(frame.tick);
  charts.add(frame.samples);
  if (selected) describe(frame.specimen);
  if (frame.count === 0 && !extinct) say('extinct', {}, 0);
  extinct = frame.count === 0;
}
let extinct = false;
let slow = 0;

let last = performance.now();
const costs = { frames: 0, since: last, draw: 0, fps: 0, drawMs: 0, worst: 0, worstShown: 0 };

function loop(now: number): void {
  requestAnimationFrame(loop);
  const elapsed = Math.min(100, now - last);
  costs.worst = Math.max(costs.worst, now - last);
  last = now;
  if (!live || !shown) return;

  if (playing) {
    time += elapsed / 1000;
    blend += (elapsed / 1000) * ((speed * TICKS_PER_SECOND) / Math.max(1, shown.ticks));
    if (blend >= 1) {
      if (ready) {
        const old = shown;
        blend = Math.min(1, blend - 1);
        display(ready);
        ready = null;
        ask(batch(), old);
      } else {
        // The worker is late: hold the last image rather than jump.
        blend = 1;
        if (!waiting) ask(batch());
      }
    } else if (!ready && !waiting) ask(batch());
  } else if (ready && (wanted !== null || landing)) {
    // Something changed while paused: settle on the newest instant.
    display(ready);
    ready = null;
    blend = 1;
    landing = false;
  } else if (wanted !== null && !waiting) {
    ask(wanted);
    wanted = null;
    landing = true;
  }

  const target = following ? place(selected) : null;
  if (target) camera.centre(target.x, target.y);
  const start = performance.now();
  renderer.draw(shown, camera, blend, time, rings());
  specimenPortrait.draw(now / 1000);
  ancestorsPortrait.draw(now / 1000);
  speciesPortrait.draw(now / 1000);
  costs.draw += performance.now() - start;
  costs.frames++;
  if (now - costs.since > 1000) {
    costs.fps = (costs.frames * 1000) / (now - costs.since);
    costs.drawMs = costs.draw / costs.frames;
    costs.worstShown = costs.worst;
    // Too slow for two seconds running, tab in view: draw fewer pixels.
    slow = costs.fps < 48 && costs.worst < 1000 ? slow + 1 : 0;
    if (slow >= 2 && renderer.sharpness > 0.75) {
      renderer.sharpness = Math.max(0.75, Math.min(renderer.sharpness, devicePixelRatio) - 0.25);
      slow = 0;
    }
    Object.assign(costs, { frames: 0, draw: 0, since: now, worst: 0 });
    $('perf').textContent = `${costs.fps.toFixed(0)} fps (worst frame ${costs.worstShown.toFixed(0)} ms)\n`
      + `${shown.count} creatures\ndraw ${costs.drawMs.toFixed(2)} ms\ntick ${shown.tickMs.toFixed(2)} ms`;
  }
}

/** Where a creature is on screen right now, or null if it is dead. */
function place(id: number): { x: number; y: number; size: number } | null {
  if (!shown || !id) return null;
  const { creatures, count } = shown;
  for (let i = 0; i < count; i++) {
    if (creatures[i * STRIDE + Field.id] === id) return placeAt(i);
  }
  return null;
}

function placeAt(i: number): { x: number; y: number; size: number } {
  const c = shown!.creatures, at = i * STRIDE;
  return {
    x: c[at + Field.fromX]! + (c[at + Field.x]! - c[at + Field.fromX]!) * blend,
    y: c[at + Field.fromY]! + (c[at + Field.y]! - c[at + Field.fromY]!) * blend,
    size: c[at + Field.genes]!,
  };
}

const bodyRadius = (size: number): number => 5 + 5 * size;

function rings(): Ring[] {
  const list: Ring[] = [];
  const target = place(selected);
  if (target) list.push({ x: target.x, y: target.y, radius: bodyRadius(target.size) * 2.1, filled: false });
  if (tool && pointer) {
    list.push({ ...camera.toWorld(pointer.x, pointer.y), radius: tool === 'food' ? FOOD_RADIUS : 40, filled: true });
  }
  return list;
}

// --- Messages from the worker -------------------------------------------------

worker.onerror = (event) => say('failed', { m: event.message }, 0);
worker.onmessage = ({ data }: MessageEvent<Reply>) => {
  switch (data.type) {
    case 'frame':
      waiting = false;
      if (!live) return;
      if (!shown) {
        display(data.frame);
        blend = 1;
      } else ready = data.frame;
      break;
    case 'progress':
      $('replay').hidden = false;
      $<HTMLProgressElement>('replay-bar').value = data.tick / data.of;
      $('replay-text').textContent = t('replaying', {
        p: Math.floor((100 * data.tick) / data.of), s: Math.ceil(data.secondsLeft),
      });
      break;
    case 'ready':
      $('replay').hidden = true;
      settings = data.settings;
      fillWorldForm(settings);
      charts.reset(data.samples, data.actions);
      shown = ready = null;
      blend = 0;
      live = true;
      if (data.matches !== null) say(data.matches ? 'sameWorld' : 'otherWorld', {}, data.matches ? 6 : 0);
      ask(0);
      break;
    case 'recipe': {
      const link = `${location.href.split('#')[0]}#w=${encodeLink(data.recipe)}`;
      $<HTMLInputElement>('link').value = link;
      const long = data.replaySeconds > LONG_REPLAY;
      $('replay-note').textContent = t(long ? 'replayLong' : 'replayShort', { s: Math.max(1, Math.round(data.replaySeconds)) });
      $('copy').className = long ? 'quiet' : 'main';
      $('save').className = long ? 'main' : 'quiet';
      break;
    }
    case 'saved':
      encodeFile(data.saved).then((blob) => download(blob, `monde-${settings.seed}.ecosysteme`), report);
      break;
    case 'failed':
      say('failed', { m: data.message }, 0);
      break;
  }
};

function report(error: unknown): void {
  if (error instanceof LinkError) say(error.problem, {}, 0);
  else say('failed', { m: String(error) }, 0);
}

function download(blob: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

let messageTimer: ReturnType<typeof setTimeout> | undefined;
function say(key: Key, values: Record<string, string | number> = {}, seconds = 5): void {
  const box = $('message');
  box.textContent = t(key, values);
  box.hidden = false;
  clearTimeout(messageTimer);
  if (seconds > 0) messageTimer = setTimeout(() => { box.hidden = true; }, seconds * 1000);
}
$('message').addEventListener('click', () => { $('message').hidden = true; });

// --- Creating, opening and sharing worlds ---------------------------------------

function leave(): void {
  live = false;
  shown = ready = null;
  select(0);
  setTool(null);
  extinct = false;
  $('message').hidden = true;
}

function create(wanted: Settings, actions: TimedAction[] = [], tick = 0, fingerprint: string | null = null): void {
  leave();
  setPlaying(true);
  send({ type: 'create', settings: canonicalSettings(wanted), actions, tick, fingerprint });
}

const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Opens the world in the address, or a fresh one. */
function start(): void {
  camera.reset();
  const text = new URLSearchParams(location.hash.slice(1)).get('w');
  // `?bench` starts a crowded world with the counters on, to measure a machine.
  if (new URLSearchParams(location.search).has('bench')) {
    $('perf').hidden = false;
    create({ ...DEFAULT_SETTINGS, fertility: 1.6, herbivores: 1950, carnivores: 50 });
    return;
  }
  if (text !== null) {
    try {
      const { settings: shared, actions, tick, fingerprint } = decodeLink(text);
      create(shared, actions, tick, fingerprint);
      return;
    } catch (error) {
      create({ ...DEFAULT_SETTINGS, seed: randomSeed() });
      report(error);
      return;
    }
  }
  create({ ...DEFAULT_SETTINGS, seed: randomSeed() });
}
addEventListener('hashchange', start);

$('replay-cancel').addEventListener('click', () => {
  $('replay').hidden = true;
  history.replaceState(null, '', location.pathname + location.search);
  create({ ...DEFAULT_SETTINGS, seed: randomSeed() });
});

const worldForm = $<HTMLFormElement>('world-form');
const field = (form: HTMLFormElement, name: string): HTMLInputElement => form.elements.namedItem(name) as HTMLInputElement;

function fillWorldForm(values: Settings): void {
  for (const [name, value] of Object.entries(values)) {
    field(worldForm, name).value = String(value);
  }
  showOutputs(worldForm);
}
function showOutputs(form: HTMLFormElement): void {
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type=range]')) {
    const digits = Number(input.step) >= 1 ? 0 : 2;
    const output = input.parentElement!.querySelector('output');
    if (output) output.textContent = formatNumber(Number(input.value), digits);
  }
}
worldForm.addEventListener('input', () => showOutputs(worldForm));
worldForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const wanted = Object.fromEntries(
    Object.keys(DEFAULT_SETTINGS).map((name) => [name, Number(field(worldForm, name).value)])) as unknown as Settings;
  history.replaceState(null, '', location.pathname + location.search);
  openPanel(null);
  create(wanted);
});
$('dice').addEventListener('click', () => { field(worldForm, 'seed').value = String(randomSeed()); });

const fileInput = $<HTMLInputElement>('file');
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file) return;
  try {
    const saved = await decodeFile(file);
    leave();
    openPanel(null);
    history.replaceState(null, '', location.pathname + location.search);
    send({ type: 'open', saved });
  } catch (error) {
    report(error);
  }
});

$('save').addEventListener('click', () => send({ type: 'save' }));
$('copy').addEventListener('click', async () => {
  const input = $<HTMLInputElement>('link');
  try {
    await navigator.clipboard.writeText(input.value);
    $('copy').textContent = t('copied');
    setTimeout(() => { $('copy').textContent = t('copy'); }, 2000);
  } catch {
    input.select();
  }
});
$('export-csv').addEventListener('click', () => {
  download(new Blob([charts.csv()], { type: 'text/csv' }), `monde-${settings.seed}.csv`);
});

// --- Panels -----------------------------------------------------------------------

const PANELS: Record<string, string> = {
  charts: 'open-charts', 'world-panel': 'open-world', 'share-panel': 'open-share', 'species-panel': 'tool-species',
};

function openPanel(id: string | null): void {
  for (const [panel, button] of Object.entries(PANELS)) {
    $(panel).hidden = panel !== id;
    if ($(button).hasAttribute('aria-expanded')) $(button).setAttribute('aria-expanded', String(panel === id));
  }
  if (id === 'charts') charts.draw();
  if (id === 'share-panel') send({ type: 'recipe' });
}
for (const [panel, button] of Object.entries(PANELS)) {
  $(panel).querySelector('.close')!.addEventListener('click', () => {
    if (panel === 'species-panel') setTool(null);
    openPanel(null);
  });
  if (panel === 'species-panel') continue;
  $(button).addEventListener('click', () => {
    setTool(null);
    openPanel($(panel).hidden ? panel : null);
  });
}

// --- Playing ------------------------------------------------------------------------

function setPlaying(on: boolean): void {
  playing = on;
  if (on) {
    wanted = null;
    landing = false;
  }
  $('play').textContent = t(on ? 'pause' : 'play');
}
$('play').addEventListener('click', () => setPlaying(!playing));

for (const value of SPEEDS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = `×${value}`;
  button.addEventListener('click', () => {
    setSpeed(value);
    setPlaying(true);
  });
  $('speeds').append(button);
}
function setSpeed(value: number): void {
  speed = value;
  SPEEDS.forEach((s, i) => pressed($('speeds').children[i] as HTMLElement, s === value));
}
setSpeed(speed);

// --- Acting on the world --------------------------------------------------------------

type Tool = 'food' | 'species';
let tool: Tool | null = null;
let pointer: { x: number; y: number } | null = null;

function setTool(next: Tool | null): void {
  tool = next;
  pressed($('tool-food'), next === 'food');
  pressed($('tool-species'), next === 'species');
  canvas.classList.toggle('aiming', next !== null);
  if (next !== 'species') $('species-panel').hidden = true;
  $('message').hidden = true;
}

function act(action: Action): void {
  const exact = canonical(action);
  send({ type: 'act', action: exact });
  charts.mark({ tick: (ready ?? shown)?.tick ?? 0, action: exact });
  // While paused, let one tick pass so that the effect shows.
  refresh(1);
}

$('tool-food').addEventListener('click', () => {
  openPanel(null);
  setTool(tool === 'food' ? null : 'food');
  if (tool) say('placeFood');
});
$('tool-drought').addEventListener('click', () => {
  act({ type: 'drought', duration: DROUGHT_SECONDS });
  say('droughtStarted');
});
$('tool-species').addEventListener('click', () => {
  if (tool === 'species') {
    setTool(null);
    return;
  }
  openPanel('species-panel');
  setTool('species');
  showSpecies();
});

const speciesForm = $<HTMLFormElement>('species-form');
const FIRST_SPECIES: Genes = { size: 1.8, speed: 2, vision: 1.4, diet: 0.9, fecundity: 2, hue: 0.78 };
function buildSpeciesForm(): void {
  const current = speciesForm.elements.length ? speciesGenes() : FIRST_SPECIES;
  speciesForm.replaceChildren(...GENES.map(({ key, name, min, max, step }) => {
    const label = document.createElement('label');
    const text = document.createElement('span'), input = document.createElement('input'), output = document.createElement('output');
    text.textContent = t(key);
    Object.assign(input, { type: 'range', name, min, max, step, value: current[name] });
    input.value = String(current[name]);
    label.append(text, input, output);
    return label;
  }));
  showSpecies();
}
function speciesGenes(): Genes {
  return Object.fromEntries(GENES.map(({ name }) => [name, Number(field(speciesForm, name).value)])) as unknown as Genes;
}
function showSpecies(): void {
  const genes = speciesGenes();
  const list = GENES.map(({ name }) => genes[name]);
  showOutputs(speciesForm);
  $('species-name').textContent = latinName(list);
  speciesPortrait.show([{ id: 1, genes: list }]);
}
speciesForm.addEventListener('input', showSpecies);
speciesForm.addEventListener('submit', (event) => event.preventDefault());

function useTool(px: number, py: number): void {
  const { x, y } = camera.toWorld(px, py);
  if (x < 0 || y < 0 || x > 2000 || y > 2000) return;
  if (tool === 'food') act({ type: 'food', x, y, radius: FOOD_RADIUS });
  else act({ type: 'species', x, y, count: SPECIES_COUNT, genes: speciesGenes() });
}

// --- Studying a creature -----------------------------------------------------------------

let selected = 0, following = false;

function select(id: number): void {
  selected = id;
  setFollowing(false);
  $('specimen').hidden = id === 0;
  send({ type: 'select', id });
  // While paused, ask for the same instant again, now with its description.
  if (id) refresh(0);
}
function setFollowing(on: boolean): void {
  following = on;
  pressed($('follow'), on);
}
$('follow').addEventListener('click', () => setFollowing(!following));
$('specimen').querySelector('.close')!.addEventListener('click', () => select(0));

function buildGenes(): void {
  $('genes').replaceChildren(...GENES.map(({ key }) => {
    const row = document.createElement('div');
    row.innerHTML = '<dt></dt><dd><span class="bar"><i></i><u></u></span><b></b></dd>';
    row.querySelector('dt')!.textContent = t(key);
    return row;
  }));
}

function describe(specimen: Specimen | null): void {
  if (!specimen || specimen.id !== selected) return;
  const { genes, mean, ancestors } = specimen;
  $('specimen-name').textContent = latinName(genes);
  $('specimen-state').textContent = specimen.alive
    ? t('age', { state: t(`state${specimen.mode}` as Key), s: formatNumber(Math.floor(specimen.age)) })
    : t('dead');
  const percent = Math.round(specimen.energy * 100);
  $('energy').setAttribute('aria-valuenow', String(percent));
  $('energy').querySelector('i')!.style.width = `${percent}%`;
  specimenPortrait.show([{ id: specimen.id, genes }]);
  GENES.forEach(({ name, min, max }, g) => {
    const row = $('genes').children[g]!;
    const at = (v: number): string => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`;
    row.querySelector<HTMLElement>('i')!.style.width = at(genes[g]!);
    const mark = row.querySelector<HTMLElement>('u')!;
    mark.style.left = at(mean[g]!);
    // A mean of colours around a wheel means nothing.
    mark.hidden = name === 'hue';
    row.querySelector('b')!.textContent = formatNumber(genes[g]!, 2);
  });

  // Founder first, itself last, and a few evenly spaced ancestors in between.
  const line = [...ancestors.toReversed(), { id: specimen.id, generation: specimen.generation, genes }];
  const steps = Math.min(5, line.length);
  const picked = Array.from({ length: steps }, (_, i) => line[steps === 1 ? 0 : Math.round((i * (line.length - 1)) / (steps - 1))]!);
  const alone = ancestors.length === 0;
  $('ancestry').textContent = alone ? t('founder') : t('lineage', { n: specimen.generation });
  $('ancestors-portrait').hidden = $('ancestor-labels').hidden = alone;
  if (alone) return;
  // Same width for both, so that each label sits under its ancestor.
  $('ancestors-portrait').style.width = $('ancestor-labels').style.width = `min(100%, ${picked.length * 94}px)`;
  ancestorsPortrait.show(picked.map((a) => ({ id: a.id, genes: a.genes })));
  $('ancestor-labels').replaceChildren(...picked.map((a) => {
    const item = document.createElement('li');
    item.textContent = t('gen', { n: a.generation });
    return item;
  }));
}

/** The creature nearest to a point of the screen, within easy reach. */
function pick(px: number, py: number): number {
  if (!shown) return 0;
  const { x, y } = camera.toWorld(px, py);
  let best = 0, bestDistance = Infinity;
  for (let i = 0; i < shown.count; i++) {
    const c = placeAt(i);
    const distance = Math.hypot(c.x - x, c.y - y) - bodyRadius(c.size);
    if (distance < 12 / camera.zoom && distance < bestDistance) {
      best = shown.creatures[i * STRIDE + Field.id]!;
      bestDistance = distance;
    }
  }
  return best;
}

// --- Pointer and keyboard -------------------------------------------------------------------

const fingers = new Map<number, { x: number; y: number }>();
let travelled = 0;

canvas.addEventListener('pointerdown', (event) => {
  canvas.setPointerCapture(event.pointerId);
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (fingers.size === 1) travelled = 0;
  else travelled = Infinity;
});
canvas.addEventListener('pointermove', (event) => {
  pointer = { x: event.clientX, y: event.clientY };
  const from = fingers.get(event.pointerId);
  if (!from) return;
  const spread = (): number => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  };
  const dx = event.clientX - from.x, dy = event.clientY - from.y;
  if (fingers.size === 2) {
    const before = spread();
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...fingers.values()];
    camera.pan(dx / 2, dy / 2);
    camera.zoomAt((a!.x + b!.x) / 2, (a!.y + b!.y) / 2, spread() / Math.max(1, before));
    return;
  }
  travelled += Math.hypot(dx, dy);
  if (travelled > 5) {
    setFollowing(false);
    camera.pan(dx, dy);
  }
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
});
canvas.addEventListener('pointerup', (event) => {
  const click = fingers.size === 1 && travelled <= 5;
  fingers.delete(event.pointerId);
  if (!click || !live) return;
  if (tool) useTool(event.clientX, event.clientY);
  else select(pick(event.clientX, event.clientY));
});
canvas.addEventListener('pointercancel', (event) => fingers.delete(event.pointerId));
canvas.addEventListener('pointerleave', () => { pointer = null; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
  camera.zoomAt(event.clientX, event.clientY, Math.exp(-pixels * (event.ctrlKey ? 0.01 : 0.0015)));
}, { passive: false });

const zoomCentre = (factor: number): void => camera.zoomAt(camera.width / 2, camera.height / 2, factor);
$('zoom-in').addEventListener('click', () => zoomCentre(1.4));
$('zoom-out').addEventListener('click', () => zoomCentre(1 / 1.4));

addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (tool) {
      setTool(null);
      openPanel(null);
    } else if (selected) select(0);
    else openPanel(null);
    return;
  }
  const typing = event.target instanceof HTMLInputElement;
  const onButton = event.target instanceof HTMLButtonElement;
  if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
  switch (event.key) {
    case ' ':
      if (onButton) return;
      setPlaying(!playing);
      break;
    case 'ArrowLeft': camera.pan(80, 0); break;
    case 'ArrowRight': camera.pan(-80, 0); break;
    case 'ArrowUp': camera.pan(0, 80); break;
    case 'ArrowDown': camera.pan(0, -80); break;
    case '+': case '=': zoomCentre(1.25); break;
    case '-': zoomCentre(0.8); break;
    case 'p': $('perf').hidden = !$('perf').hidden; break;
    default: return;
  }
  event.preventDefault();
});

// --- Language, layout, start -------------------------------------------------------------------

function translate(): void {
  translatePage();
  $('language').textContent = t('otherLanguage');
  setPlaying(playing);
  buildGenes();
  buildSpeciesForm();
  charts.build();
  showOutputs(worldForm);
  if (shown) {
    display({ ...shown, samples: [] });
    if (!$('share-panel').hidden) send({ type: 'recipe' });
  }
}
$('language').addEventListener('click', () => {
  toggleLanguage();
  $('message').hidden = true;
  translate();
});

new ResizeObserver(() => camera.resize(canvas.clientWidth, canvas.clientHeight)).observe(canvas);
camera.resize(canvas.clientWidth, canvas.clientHeight);
translate();
start();
requestAnimationFrame(loop);
