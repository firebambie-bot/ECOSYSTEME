import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { GENE_COUNT, MAX_CREATURES, WORLD_SIZE, World, measure } from '../src/engine/index.ts';
import type { TimedAction } from '../src/engine/index.ts';
import { meatYield, plantYield } from '../src/engine/genes.ts';
import { Rng } from '../src/engine/rng.ts';
import { RULES } from '../src/engine/rules.ts';

const CREATURE = { size: 1, speed: 1, vision: 1, diet: 0.1, fecundity: 2, hue: 0.6 };
const ACTIONS: TimedAction[] = [
  { tick: 100, action: { type: 'food', x: 500, y: 500, radius: 150 } },
  { tick: 400, action: { type: 'drought', duration: 20 } },
  { tick: 900, action: { type: 'species', x: 1500, y: 700, count: 30, genes: CREATURE } },
];

test('the same seed and actions give exactly the same world', () => {
  const a = new World({ seed: 42 }, ACTIONS).run(3000);
  const b = new World({ seed: 42 }, ACTIONS).run(3000);
  assert.equal(a.fingerprint(), b.fingerprint());
  assert.deepEqual(a.snapshot(), b.snapshot());
});

test('a known world keeps its fingerprint', () => {
  // If this changes, old links no longer replay the same world: bump RULES_VERSION.
  assert.equal(new World({ seed: 42 }, ACTIONS).run(3000).fingerprint(), '4305ca98');
});

test('another seed or another action gives another world', () => {
  const base = new World({ seed: 42 }).run(500).fingerprint();
  assert.notEqual(new World({ seed: 43 }).run(500).fingerprint(), base);
  assert.notEqual(new World({ seed: 42 }, ACTIONS).run(500).fingerprint(), base);
});

test('actions taken live replay from the recorded history', () => {
  const live = new World({ seed: 7 });
  for (const { tick, action } of ACTIONS) {
    live.run(tick - live.tick);
    live.act(action);
  }
  live.run(1500 - live.tick);
  const replay = new World({ seed: 7 }, live.history).run(1500);
  assert.equal(replay.fingerprint(), live.fingerprint());
});

test('a restored snapshot continues exactly like the original', () => {
  const original = new World({ seed: 5 }, ACTIONS).run(700);
  const copy = World.restore(original.snapshot());
  assert.equal(copy.fingerprint(), original.fingerprint());
  original.run(800);
  copy.run(800);
  assert.equal(copy.fingerprint(), original.fingerprint());
});

test('actions cannot be scheduled out of order', () => {
  const world = new World({ seed: 1 }, ACTIONS);
  assert.throws(() => world.act({ type: 'drought', duration: 5 }), RangeError);
});

test('creatures stay inside the world with valid energy and genes', () => {
  const world = new World({ seed: 9 });
  for (let k = 0; k < 40; k++) {
    world.run(100);
    const ids = new Set<number>();
    for (let i = 0; i < world.count; i++) {
      ids.add(world.id[i]!);
      assert.ok(world.x[i]! >= 0 && world.x[i]! < WORLD_SIZE);
      assert.ok(world.y[i]! >= 0 && world.y[i]! < WORLD_SIZE);
      const size = world.genes[i * GENE_COUNT]!;
      assert.ok(world.energy[i]! > 0 && world.energy[i]! <= RULES.reservePerSize * size + 1e-9);
      assert.ok(world.target[i]! < world.count);
    }
    assert.equal(ids.size, world.count);
    assert.ok(world.plants.every((p) => p >= 0));
  }
});

test('births and deaths add up to the population', () => {
  const world = new World({ seed: 3, herbivores: 300, carnivores: 30 }).run(3000);
  const { hunger, age, hunted } = world.deaths;
  assert.equal(330 + world.births - hunger - age - hunted, world.count);
  assert.ok(world.births > 0 && hunger > 0 && hunted > 0);
});

test('without plants everyone starves', () => {
  const world = new World({ seed: 2, carnivores: 0 });
  world.plants.fill(0);
  world.act({ type: 'drought', duration: 600 });
  world.run(4000);
  assert.equal(world.count, 0);
});

test('a drought slows the plants down and ends', () => {
  const world = new World({ seed: 2, herbivores: 0, carnivores: 0 });
  world.act({ type: 'drought', duration: 5 });
  const before = measure(world).plants;
  world.run(100);
  assert.equal(measure(world).plants, before);
  world.run(100);
  assert.ok(measure(world).plants > before);
});

test('the population never exceeds its limit', () => {
  const world = new World({ seed: 1, herbivores: 3990, carnivores: 0, fertility: 5 });
  for (let i = 0; i < 1500; i++) {
    world.step();
    assert.ok(world.count <= MAX_CREATURES);
  }
});

test('an omnivore gets less from both foods than a specialist', () => {
  assert.equal(plantYield(0), 1);
  assert.equal(meatYield(1), 1);
  assert.ok(plantYield(0.5) + meatYield(0.5) < 1);
});

test('hue has no effect on the fate of a world', () => {
  const run = (hue: number): World => {
    const world = new World({ seed: 11, herbivores: 0, carnivores: 0 });
    world.act({ type: 'species', x: 1000, y: 1000, count: 100, genes: { ...CREATURE, hue } });
    return world.run(2000);
  };
  const a = run(0.1), b = run(0.8);
  assert.equal(a.count, b.count);
  assert.deepEqual(a.energy, b.energy);
  assert.notEqual(a.fingerprint(), b.fingerprint());
});

test('the generator is uniform and its bell curve is centred', () => {
  const rng = new Rng(123);
  let sum = 0, bell = 0, bell2 = 0;
  const n = 100_000;
  for (let i = 0; i < n; i++) {
    const u = rng.next();
    assert.ok(u >= 0 && u < 1);
    sum += u;
    const b = rng.bell();
    bell += b;
    bell2 += b * b;
  }
  assert.ok(Math.abs(sum / n - 0.5) < 0.01);
  assert.ok(Math.abs(bell / n) < 0.02);
  assert.ok(Math.abs(bell2 / n - 1) < 0.03);
});

test('the engine only uses exactly specified arithmetic', () => {
  const allowed = new Set(['floor', 'min', 'max', 'round', 'abs', 'imul', 'sqrt']);
  const dir = new URL('../src/engine/', import.meta.url);
  for (const file of readdirSync(dir)) {
    const code = readFileSync(new URL(file, dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    for (const [, name] of code.matchAll(/Math\.(\w+)/g)) {
      assert.ok(allowed.has(name!), `${file} uses Math.${name}`);
    }
    assert.ok(!/\*\*|Date|performance|document|window/.test(code), `${file} uses something forbidden`);
  }
});
