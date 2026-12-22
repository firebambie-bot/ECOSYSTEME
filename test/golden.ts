import type { TimedAction } from '../src/engine/index.ts';

const actions: TimedAction[] = [
  { tick: 100, action: { type: 'food', x: 500, y: 500, radius: 150 } },
  { tick: 400, action: { type: 'drought', duration: 20 } },
  {
    tick: 900,
    action: {
      type: 'species', x: 1500, y: 700, count: 30,
      genes: { size: 1, speed: 1, vision: 1, diet: 0.1, fecundity: 2, hue: 0.6 },
    },
  },
];

/** A reference world. Every engine and browser must reach this fingerprint. */
export const GOLDEN = { seed: 42, actions, ticks: 3000, fingerprint: 'dd84a6c7' };
