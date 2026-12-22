import { DIET, GENE_COUNT, GENE_NAMES } from './genes.ts';
import type { Genes } from './genes.ts';
import type { World } from './world.ts';

export interface Stats {
  herbivores: number;
  carnivores: number;
  plants: number;
  /** Mean genes of everyone. Hue wraps around, so its mean is only a rough guide. */
  mean: Genes;
}

/** Creatures with a diet of 0.5 or more count as carnivores. */
export function measure(world: World, keep: (diet: number) => boolean = () => true): Stats {
  const sums = new Float64Array(GENE_COUNT);
  let carnivores = 0, kept = 0;
  for (let i = 0; i < world.count; i++) {
    const diet = world.genes[i * GENE_COUNT + DIET]!;
    if (diet >= 0.5) carnivores++;
    if (!keep(diet)) continue;
    kept++;
    for (let g = 0; g < GENE_COUNT; g++) sums[g]! += world.genes[i * GENE_COUNT + g]!;
  }
  let plants = 0;
  for (const p of world.plants) plants += p;
  const mean = Object.fromEntries(
    GENE_NAMES.map((name, g) => [name, kept ? sums[g]! / kept : 0]),
  ) as unknown as Genes;
  return { herbivores: world.count - carnivores, carnivores, plants, mean };
}
