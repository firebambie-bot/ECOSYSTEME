import type { Rng } from './rng.ts';
import { RULES } from './rules.ts';

export interface Genes {
  size: number;
  speed: number;
  vision: number;
  /** 0 is a pure herbivore, 1 a pure carnivore. */
  diet: number;
  /** Average number of young per litter. */
  fecundity: number;
  /** Neutral: no rule reads it. It wraps around, like a colour wheel. */
  hue: number;
}

export const GENE_NAMES = ['size', 'speed', 'vision', 'diet', 'fecundity', 'hue'] as const;
export const GENE_COUNT = GENE_NAMES.length;

/** Index of each gene in a creature's block of the gene array. */
export const SIZE = 0, SPEED = 1, VISION = 2, DIET = 3, FECUNDITY = 4, HUE = 5;

const MIN = [0.4, 0.4, 0.4, 0, 1, 0];
const MAX = [3, 3, 3, 1, 6, 1];
/** Mutation scale. Diet and hue span 0..1, so they move by a fixed amount. */
const RELATIVE = [true, true, true, false, true, false];

function bound(gene: number, value: number): number {
  if (gene === HUE) return value - Math.floor(value);
  return value < MIN[gene]! ? MIN[gene]! : value > MAX[gene]! ? MAX[gene]! : value;
}

/** Copies one creature's genes to another place, with small mutations. */
export function inherit(
  from: Float64Array, fromAt: number,
  to: Float64Array, toAt: number,
  rng: Rng, mutation: number,
): void {
  for (let g = 0; g < GENE_COUNT; g++) {
    const value = from[fromAt + g]!;
    const scale = RULES.mutation * mutation * (RELATIVE[g] ? value : 1);
    to[toAt + g] = bound(g, value + rng.bell() * scale);
  }
}

export function packGenes(genes: Genes): Float64Array {
  return Float64Array.from(GENE_NAMES, (name, g) => bound(g, genes[name]));
}

/** What a diet extracts from plants and from meat. Specialists do best. */
export function plantYield(diet: number): number {
  return (1 - diet) * Math.sqrt(1 - diet);
}
export function meatYield(diet: number): number {
  return diet * Math.sqrt(diet);
}
