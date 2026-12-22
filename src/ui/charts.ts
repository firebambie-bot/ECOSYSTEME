import { TICKS_PER_SECOND } from '../engine/index.ts';
import type { TimedAction } from '../engine/index.ts';
import type { Sample } from '../sim/protocol.ts';
import type { Key } from './i18n.ts';
import { formatNumber, t } from './i18n.ts';

type Series = Exclude<keyof Sample, 'tick'>;
/** One plot per measure: their scales differ too much to share an axis. */
const PLOTS: { series: Series; key: Key; digits: number }[] = [
  { series: 'herbivores', key: 'herbivores', digits: 0 },
  { series: 'carnivores', key: 'carnivores', digits: 0 },
  { series: 'size', key: 'size', digits: 2 },
  { series: 'speed', key: 'speedGene', digits: 2 },
  { series: 'vision', key: 'vision', digits: 2 },
  { series: 'diet', key: 'diet', digits: 2 },
  { series: 'fecundity', key: 'fecundity', digits: 2 },
];
const WIDTH = 260, HEIGHT = 44, MAX_POINTS = 260;
const SVG = 'http://www.w3.org/2000/svg';

export function formatTime(tick: number): string {
  const seconds = Math.floor(tick / TICKS_PER_SECOND);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function shape(name: string, attributes: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, String(v));
  return el;
}

/** Small multiples over the same time span, with one shared cursor. */
export class Charts {
  private readonly root: HTMLElement;
  private samples: Sample[] = [];
  private actions: TimedAction[] = [];
  private rows: { value: HTMLElement; range: HTMLElement; svg: SVGElement }[] = [];
  /** Position of the pointer along the time axis, 0 to 1. */
  private pointer: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('pointermove', (event) => {
      const box = this.rows[0]?.svg.getBoundingClientRect();
      if (!box) return;
      this.pointer = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
      this.draw();
    });
    root.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.draw();
    });
    this.build();
  }

  build(): void {
    const figures: HTMLElement[] = [];
    this.rows = PLOTS.map(({ series, key }) => {
      const figure = document.createElement('figure');
      figure.className = series;
      const caption = document.createElement('figcaption');
      const name = document.createElement('span'), value = document.createElement('b'), range = document.createElement('small');
      name.textContent = t(key);
      caption.append(name, value);
      const svg = shape('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': t(key) });
      figure.append(caption, svg, range);
      figures.push(figure);
      return { value, range, svg };
    });
    this.root.replaceChildren(...figures);
    this.draw();
  }

  reset(samples: Sample[], actions: TimedAction[]): void {
    this.samples = [...samples];
    this.actions = [...actions];
    this.draw();
  }

  add(samples: Sample[]): void {
    if (samples.length === 0) return;
    this.samples.push(...samples);
    this.draw();
  }

  mark(action: TimedAction): void {
    this.actions.push(action);
  }

  draw(): void {
    if (this.root.offsetParent === null || this.samples.length === 0) return;
    const last = this.samples.at(-1)!;
    const end = Math.max(last.tick, 1);
    const stride = Math.max(1, Math.ceil(this.samples.length / MAX_POINTS));
    // Counting back from the newest point keeps the end of the line exact.
    const shown = this.samples.filter((_, i) => (this.samples.length - 1 - i) % stride === 0);
    const focus = this.pointer === null ? last
      : shown.reduce((a, b) => Math.abs(b.tick - this.pointer! * end) < Math.abs(a.tick - this.pointer! * end) ? b : a);

    PLOTS.forEach(({ series, digits }, k) => {
      const { svg, value, range } = this.rows[k]!;
      const values = shown.map((s) => s[series]);
      const count = digits === 0;
      let low = count ? 0 : Math.min(...values), high = Math.max(...values);
      // A flat gene should look flat, not like noise blown up to full height.
      const least = count ? 1 : 0.2;
      if (high - low < least) {
        const middle = (high + low) / 2;
        low = Math.max(0, middle - least / 2);
        high = low + least;
      }
      const x = (tick: number): number => (tick / end) * WIDTH;
      const y = (v: number): number => HEIGHT - 3 - ((v - low) / (high - low)) * (HEIGHT - 6);
      const path = shown.map((s, i) => `${i ? 'L' : 'M'}${x(s.tick).toFixed(1)} ${y(s[series]).toFixed(1)}`).join('');
      svg.replaceChildren(
        ...this.actions.filter((a) => a.tick <= end)
          .map((a) => shape('line', { class: `event ${a.action.type}`, x1: x(a.tick), x2: x(a.tick), y1: 0, y2: HEIGHT })),
        shape('line', { class: 'base', x1: 0, x2: WIDTH, y1: HEIGHT - 0.5, y2: HEIGHT - 0.5 }),
        shape('path', { class: 'line', d: path }),
        ...(this.pointer === null ? [] : [
          shape('line', { class: 'cursor', x1: x(focus.tick), x2: x(focus.tick), y1: 0, y2: HEIGHT }),
        ]),
      );
      value.textContent = formatNumber(focus[series], digits)
        + (this.pointer === null ? '' : `  ·  ${formatTime(focus.tick)}`);
      range.textContent = `${formatNumber(low, digits)} – ${formatNumber(high, digits)}`;
    });
  }

  csv(): string {
    const columns = ['tick', ...PLOTS.map((p) => p.series)] as (keyof Sample)[];
    return [columns.join(','), ...this.samples.map((s) => columns.map((c) => s[c]).join(','))].join('\n');
  }
}
