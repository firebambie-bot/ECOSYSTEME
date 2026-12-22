import type { Action, Genes, Settings, TimedAction } from '../engine/index.ts';
import { RULES_VERSION, WORLD_SIZE } from '../engine/index.ts';
import type { Recipe } from '../sim/protocol.ts';

/** Version of the byte layout below. The rules have their own version. */
export const LINK_FORMAT = 1;

export type LinkProblem = 'damaged' | 'format' | 'rules';

export class LinkError extends Error {
  readonly problem: LinkProblem;
  constructor(problem: LinkProblem) {
    super(`Link cannot be opened: ${problem}`);
    this.problem = problem;
  }
}

/** Largest values a link may ask for, so that a forged one stays harmless. */
export const LIMITS = {
  fertility: [0.2, 3], mutation: [0, 5], herbivores: [0, 2000], carnivores: [0, 500],
  radius: [20, 400], duration: [1, 600], count: [1, 200], tick: [0, 20 * 3600 * 24],
} as const;

/** Steps per unit of each gene in its byte. */
const GENE_STEPS: [keyof Genes, number][] = [
  ['size', 80], ['speed', 80], ['vision', 80], ['diet', 200], ['fecundity', 40], ['hue', 250],
];

class Writer {
  readonly bytes: number[] = [];
  byte(v: number): void {
    this.bytes.push(v & 255);
  }
  uint32(v: number): void {
    for (let shift = 0; shift < 32; shift += 8) this.byte(v >>> shift);
  }
  /** Small numbers take one byte, larger ones as many as they need. */
  varint(v: number): void {
    let rest = Math.round(v);
    while (rest >= 128) {
      this.byte((rest % 128) | 128);
      rest = Math.floor(rest / 128);
    }
    this.byte(rest);
  }
}

class Reader {
  private at = 0;
  private readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
  byte(): number {
    const v = this.bytes[this.at++];
    if (v === undefined) throw new LinkError('damaged');
    return v;
  }
  uint32(): number {
    let v = 0;
    for (let shift = 0; shift < 32; shift += 8) v |= this.byte() << shift;
    return v >>> 0;
  }
  varint(): number {
    let v = 0, unit = 1;
    for (let i = 0; i < 6; i++) {
      const b = this.byte();
      v += (b & 127) * unit;
      if (b < 128) return v;
      unit *= 128;
    }
    throw new LinkError('damaged');
  }
  within([min, max]: readonly [number, number], value: number): number {
    if (value < min || value > max) throw new LinkError('damaged');
    return value;
  }
  end(): void {
    if (this.at !== this.bytes.length) throw new LinkError('damaged');
  }
}

function writeAction(w: Writer, action: Action): void {
  switch (action.type) {
    case 'food':
      w.byte(1);
      w.varint(action.x);
      w.varint(action.y);
      w.varint(action.radius);
      break;
    case 'drought':
      w.byte(2);
      w.varint(action.duration);
      break;
    case 'species':
      w.byte(3);
      w.varint(action.x);
      w.varint(action.y);
      w.varint(action.count);
      for (const [gene, steps] of GENE_STEPS) w.byte(Math.round(action.genes[gene] * steps));
      break;
  }
}

function readAction(r: Reader): Action {
  const place = (): number => r.within([0, WORLD_SIZE], r.varint());
  switch (r.byte()) {
    case 1:
      return { type: 'food', x: place(), y: place(), radius: r.within(LIMITS.radius, r.varint()) };
    case 2:
      return { type: 'drought', duration: r.within(LIMITS.duration, r.varint()) };
    case 3: {
      const x = place(), y = place(), count = r.within(LIMITS.count, r.varint());
      const genes = Object.fromEntries(
        GENE_STEPS.map(([gene, steps]) => [gene, r.byte() / steps])) as unknown as Genes;
      return { type: 'species', x, y, count, genes };
    }
    default:
      throw new LinkError('damaged');
  }
}

/**
 * Rounds an action to what a link can hold. Every action goes through this
 * before it reaches the world, so that a replay is exact.
 */
export function canonical(action: Action): Action {
  const w = new Writer();
  writeAction(w, action);
  return readAction(new Reader(Uint8Array.from(w.bytes)));
}

/** Same rounding for the settings of a new world. */
export function canonicalSettings(settings: Settings): Settings {
  return {
    ...settings,
    seed: settings.seed >>> 0,
    fertility: Math.round(settings.fertility * 100) / 100,
    mutation: Math.round(settings.mutation * 100) / 100,
  };
}

export function encodeLink(recipe: Recipe): string {
  const w = new Writer();
  const { settings } = recipe;
  w.byte(LINK_FORMAT);
  w.byte(RULES_VERSION);
  w.uint32(settings.seed);
  w.varint(settings.fertility * 100);
  w.varint(settings.mutation * 100);
  w.varint(settings.herbivores);
  w.varint(settings.carnivores);
  w.varint(recipe.tick);
  w.uint32(parseInt(recipe.fingerprint, 16));
  // Actions planned for later have not happened yet: a link stops at its tick.
  const past = recipe.actions.filter((a) => a.tick <= recipe.tick);
  w.varint(past.length);
  let last = 0;
  for (const { tick, action } of past) {
    w.varint(tick - last);
    last = tick;
    writeAction(w, action);
  }
  return toBase64Url(Uint8Array.from(w.bytes));
}

export function decodeLink(text: string): Recipe {
  const r = new Reader(fromBase64Url(text));
  if (r.byte() !== LINK_FORMAT) throw new LinkError('format');
  if (r.byte() !== RULES_VERSION) throw new LinkError('rules');
  const settings: Settings = {
    seed: r.uint32(),
    fertility: r.within(LIMITS.fertility, r.varint() / 100),
    mutation: r.within(LIMITS.mutation, r.varint() / 100),
    herbivores: r.within(LIMITS.herbivores, r.varint()),
    carnivores: r.within(LIMITS.carnivores, r.varint()),
  };
  const tick = r.within(LIMITS.tick, r.varint());
  const fingerprint = r.uint32().toString(16).padStart(8, '0');
  const actions: TimedAction[] = [];
  const count = r.varint();
  let at = 0;
  for (let i = 0; i < count; i++) {
    at = r.within([0, tick], at + r.varint());
    actions.push({ tick: at, action: readAction(r) });
  }
  r.end();
  return { settings, actions, tick, fingerprint };
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  let binary: string;
  try {
    binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    throw new LinkError('damaged');
  }
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
