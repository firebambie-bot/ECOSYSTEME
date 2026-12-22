/** Measures the cost of one tick with about 2,000 creatures. */
import { World } from '../src/engine/index.ts';

const world = new World({ seed: 1, fertility: 1.6, herbivores: 1950, carnivores: 50 });
world.run(100);
const times: number[] = [];
let creatures = 0;
for (let i = 0; i < 1000; i++) {
  const start = performance.now();
  world.step();
  times.push(performance.now() - start);
  creatures += world.count;
}
times.sort((a, b) => a - b);
const at = (q: number): string => times[Math.floor(q * times.length)]!.toFixed(3);
console.log(`Average population: ${Math.round(creatures / times.length)}`);
console.log(`Tick: median ${at(0.5)} ms, 95th percentile ${at(0.95)} ms, worst ${times.at(-1)!.toFixed(3)} ms`);
