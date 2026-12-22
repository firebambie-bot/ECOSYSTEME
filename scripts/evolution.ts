/**
 * Compares evolution in poor, rich and hunter-free worlds, with hue as a neutral control.
 * Usage: npm run evolution -- [seeds] [minutes]
 */
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DIET, GENE_COUNT, HUE } from '../src/engine/genes.ts';
import type { Genes, Settings } from '../src/engine/index.ts';
import { TICKS_PER_SECOND, World, measure } from '../src/engine/index.ts';
import { runAll } from './pool.ts';

interface Job { settings: Partial<Settings>; minutes: number }

const TRACKED = ['size', 'speed', 'vision', 'fecundity', 'hue'] as const;
/** How far one mutation typically moves each gene from its starting value. */
const STEP = { size: 0.05, speed: 0.05, vision: 0.05, fecundity: 0.1, hue: 0.05 };

const isHerbivore = (diet: number): boolean => diet < 0.5;

/** Mean hue on the colour wheel, as an offset from the start in -0.5..0.5. */
function hueShift(world: World, start: number): number {
  let sx = 0, sy = 0;
  for (let i = 0; i < world.count; i++) {
    if (!isHerbivore(world.genes[i * GENE_COUNT + DIET]!)) continue;
    const a = 2 * Math.PI * (world.genes[i * GENE_COUNT + HUE]! - start);
    sx += Math.cos(a);
    sy += Math.sin(a);
  }
  return Math.atan2(sy, sx) / (2 * Math.PI);
}

/** Shift of the herbivores' mean genes, or null if they died out. */
function shift({ settings, minutes }: Job): Genes | null {
  const world = new World(settings);
  const start = measure(world, isHerbivore).mean;
  world.run(minutes * 60 * TICKS_PER_SECOND);
  if (measure(world).herbivores === 0) return null;
  const end = measure(world, isHerbivore).mean;
  return {
    size: end.size - start.size,
    speed: end.speed - start.speed,
    vision: end.vision - start.vision,
    diet: end.diet - start.diet,
    fecundity: end.fecundity - start.fecundity,
    hue: hueShift(world, start.hue),
  };
}

if (isMainThread) {
  const seeds = Number(process.argv[2] ?? 12), minutes = Number(process.argv[3] ?? 20);
  const places: Record<string, Partial<Settings>> = {
    poor: { fertility: 0.6 },
    rich: { fertility: 1.6 },
    'no hunters': { carnivores: 0 },
  };
  const jobs = Object.values(places).flatMap((place) =>
    Array.from({ length: seeds }, (_, i) => ({ settings: { ...place, seed: i + 1 }, minutes })));
  const shifts = await runAll<Job, Genes | null>(import.meta.url, jobs);
  console.log(`Shift of herbivore genes after ${minutes} min, in mutation steps, over ${seeds} seeds.`);
  console.log('mean ± standard error; (n/m) = worlds that moved in the commoner direction.');
  const table: Record<string, Record<string, string>> = {};
  for (const gene of TRACKED) {
    const row: Record<string, string> = {};
    Object.keys(places).forEach((place, p) => {
      const values = shifts.slice(p * seeds, (p + 1) * seeds)
        .filter((s) => s !== null).map((s) => s[gene] / STEP[gene]);
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1);
      const up = values.filter((v) => v > 0).length;
      row[place] = `${mean.toFixed(1)} ± ${Math.sqrt(variance / values.length).toFixed(1)}`
        + ` (${Math.max(up, values.length - up)}/${values.length})`;
    });
    table[gene] = row;
  }
  console.table(table);
} else {
  parentPort!.postMessage(shift(workerData as Job));
}
