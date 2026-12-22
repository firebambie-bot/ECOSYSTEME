/**
 * Runs many worlds without display and reports how many stay alive.
 * Usage: npm run trials -- [seeds] [minutes] [first seed]
 */
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { MAX_CREATURES, TICKS_PER_SECOND, World, measure } from '../src/engine/index.ts';
import { runAll } from './pool.ts';

interface Job { seed: number; minutes: number }
interface Trial {
  seed: number;
  outcome: 'alive' | 'extinct' | 'explosion';
  minute: number;
  herbivores: string;
  carnivores: string;
  genes: string;
}

/** The first minutes are a settling period, left out of the ranges. */
const SETTLING = 3;

function trial({ seed, minutes }: Job): Trial {
  const world = new World({ seed });
  const range = { h: [Infinity, 0], c: [Infinity, 0] };
  let outcome: Trial['outcome'] = 'alive';
  const stepsPerMinute = 6;
  let k = 0;
  while (k < minutes * stepsPerMinute && outcome === 'alive') {
    world.run((60 / stepsPerMinute) * TICKS_PER_SECOND);
    k++;
    const { herbivores, carnivores } = measure(world);
    if (k >= SETTLING * stepsPerMinute) {
      range.h = [Math.min(range.h[0]!, herbivores), Math.max(range.h[1]!, herbivores)];
      range.c = [Math.min(range.c[0]!, carnivores), Math.max(range.c[1]!, carnivores)];
    }
    if (herbivores === 0 || carnivores === 0) outcome = 'extinct';
    // Litters are refused when they do not fit, so the count stops just short.
    else if (world.count > MAX_CREATURES - 10) outcome = 'explosion';
  }
  const end = measure(world);
  const { size, speed, vision, diet, fecundity } = end.mean;
  return {
    seed,
    outcome,
    minute: Math.round(k / stepsPerMinute),
    herbivores: `${end.herbivores} (${range.h[0]}-${range.h[1]})`,
    carnivores: `${end.carnivores} (${range.c[0]}-${range.c[1]})`,
    genes: [size, speed, vision, diet, fecundity].map((v) => v.toFixed(2)).join(' '),
  };
}

if (isMainThread) {
  const seeds = Number(process.argv[2] ?? 20), minutes = Number(process.argv[3] ?? 30);
  const first = Number(process.argv[4] ?? 1);
  const jobs = Array.from({ length: seeds }, (_, i) => ({ seed: first + i, minutes }));
  const trials = await runAll<Job, Trial>(import.meta.url, jobs);
  console.log(`${seeds} seeds from ${first}, ${minutes} simulated minutes. Counts: end (min-max after ${SETTLING} min).`);
  console.log('Genes: size speed vision diet fecundity');
  console.table(trials);
  for (const outcome of ['alive', 'extinct', 'explosion']) {
    console.log(`${outcome}: ${trials.filter((t) => t.outcome === outcome).length}/${seeds}`);
  }
} else {
  parentPort!.postMessage(trial(workerData as Job));
}
