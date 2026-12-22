import type { Action, Settings, Snapshot, TimedAction } from '../engine/index.ts';
import type { Ancestor } from './lineage.ts';

/** Floats per creature in a frame. See `Field`. */
export const STRIDE = 20;
/** Where each value sits in a creature's block of a frame. */
export const Field = {
  fromX: 0, fromY: 1, x: 2, y: 3,
  fromDx: 4, fromDy: 5, dx: 6, dy: 7,
  genes: 8, // size, speed, vision, diet, fecundity, hue
  energy: 14, mode: 15,
  id: 16, age: 17, pace: 18,
} as const;

/** One point of the charts, taken every SAMPLE_EVERY ticks. */
export interface Sample {
  tick: number;
  herbivores: number;
  carnivores: number;
  size: number;
  speed: number;
  vision: number;
  diet: number;
  fecundity: number;
}
export const SAMPLE_EVERY = 100;

export interface Specimen {
  id: number;
  alive: boolean;
  generation: number;
  genes: number[];
  /** Share of its full reserve, 0 to 1. */
  energy: number;
  /** In seconds. */
  age: number;
  mode: number;
  /** From the parent back to the founder. */
  ancestors: Ancestor[];
  /** Mean genes of the living, for comparison. */
  mean: number[];
}

export interface Frame {
  tick: number;
  /** How many ticks separate the start and the end of this frame. */
  ticks: number;
  count: number;
  creatures: Float32Array<ArrayBuffer>;
  /** Plant cover, 0 to 255 per cell. */
  plants: Uint8Array<ArrayBuffer>;
  drought: boolean;
  herbivores: number;
  carnivores: number;
  specimen: Specimen | null;
  samples: Sample[];
  /** Smoothed cost of one tick, in milliseconds. */
  tickMs: number;
}

/** What a saved file holds: the full state, so that nothing is replayed. */
export interface SavedWorld {
  snapshot: Snapshot;
  ancestors: Ancestor[];
  samples: Sample[];
}

export interface Recipe {
  settings: Settings;
  actions: TimedAction[];
  tick: number;
  fingerprint: string;
}

export type Request =
  | { type: 'create'; settings: Partial<Settings>; actions: TimedAction[]; tick: number; fingerprint: string | null }
  | { type: 'open'; saved: SavedWorld }
  | { type: 'advance'; ticks: number; recycle: Frame | null }
  | { type: 'act'; action: Action }
  | { type: 'select'; id: number }
  | { type: 'recipe' }
  | { type: 'save' };

export type Reply =
  | { type: 'progress'; tick: number; of: number; secondsLeft: number }
  | { type: 'ready'; settings: Settings; actions: TimedAction[]; samples: Sample[]; matches: boolean | null }
  | { type: 'frame'; frame: Frame }
  | { type: 'recipe'; recipe: Recipe; replaySeconds: number }
  | { type: 'saved'; saved: SavedWorld }
  | { type: 'failed'; message: string };

