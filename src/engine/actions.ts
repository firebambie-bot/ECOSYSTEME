import type { Genes } from './genes.ts';

/** What a person can do to the world. Lengths are world units, times seconds. */
export type Action =
  | { type: 'food'; x: number; y: number; radius: number }
  | { type: 'drought'; duration: number }
  | { type: 'species'; x: number; y: number; count: number; genes: Genes };

/** An action and the tick just before which it applies. */
export interface TimedAction {
  tick: number;
  action: Action;
}

export interface Settings {
  /** Unsigned 32-bit integer. */
  seed: number;
  /** Multiplies the fertility of the whole world. */
  fertility: number;
  /** Multiplies the size of mutations. */
  mutation: number;
  herbivores: number;
  carnivores: number;
}

export const DEFAULT_SETTINGS: Settings = {
  seed: 1,
  fertility: 1,
  mutation: 1,
  herbivores: 400,
  carnivores: 40,
};
