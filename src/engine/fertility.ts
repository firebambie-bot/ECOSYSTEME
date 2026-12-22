import type { Rng } from './rng.ts';
import { PLANT_GRID } from './rules.ts';

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Smooth random hills, built from a coarse lattice of random heights. */
function addNoise(out: Float64Array, rng: Rng, lattice: number, weight: number): void {
  const side = lattice + 1;
  const heights = Float64Array.from({ length: side * side }, () => rng.next());
  for (let y = 0; y < PLANT_GRID; y++) {
    const v = (y / PLANT_GRID) * lattice;
    const row = Math.floor(v), fy = smooth(v - row);
    for (let x = 0; x < PLANT_GRID; x++) {
      const u = (x / PLANT_GRID) * lattice;
      const col = Math.floor(u), fx = smooth(u - col);
      const at = row * side + col;
      const top = heights[at]! * (1 - fx) + heights[at + 1]! * fx;
      const bottom = heights[at + side]! * (1 - fx) + heights[at + side + 1]! * fx;
      out[y * PLANT_GRID + x]! += weight * (top * (1 - fy) + bottom * fy);
    }
  }
}

/** Fertility of each plant cell: from 0.05 (barren) to 1 (lush), times `level`. */
export function makeFertility(rng: Rng, level: number): Float64Array {
  const map = new Float64Array(PLANT_GRID * PLANT_GRID);
  addNoise(map, rng, 5, 0.7);
  addNoise(map, rng, 13, 0.3);
  let min = Infinity, max = -Infinity;
  for (const h of map) {
    if (h < min) min = h;
    if (h > max) max = h;
  }
  for (let i = 0; i < map.length; i++) {
    map[i] = level * (0.05 + 0.95 * smooth((map[i]! - min) / (max - min)));
  }
  return map;
}
