import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS, World } from '../src/engine/index.ts';
import type { Action } from '../src/engine/index.ts';
import { decodeFile, encodeFile } from '../src/share/file.ts';
import { LinkError, canonical, canonicalSettings, decodeLink, encodeLink } from '../src/share/link.ts';
import { Simulation } from '../src/sim/simulation.ts';

const ACTIONS: Action[] = [
  { type: 'food', x: 512.4, y: 1300.7, radius: 120 },
  { type: 'drought', duration: 30 },
  { type: 'species', x: 1500, y: 700, count: 25, genes: { size: 1.234, speed: 2, vision: 0.7, diet: 0.913, fecundity: 3.3, hue: 0.777 } },
];

/** A world someone has played with, exactly as the app does it. */
function played(ticks = 2000): Simulation {
  const settings = canonicalSettings({ ...DEFAULT_SETTINGS, seed: 3_000_000_123, fertility: 1.2345 });
  const sim = Simulation.create(settings, []);
  for (let i = 0; i < ticks; i++) {
    if (i % 300 === 100) sim.act(canonical(ACTIONS[Math.floor(i / 300) % 3]!));
    sim.step();
  }
  return sim;
}

const problem = (name: string) => (e: unknown): boolean => e instanceof LinkError && e.problem === name;

test('opening a link gives exactly the world that was shared', () => {
  const original = played();
  const { settings, actions, tick, fingerprint } = decodeLink(encodeLink(original.recipe()));
  const opened = new World(settings, actions).run(tick);
  assert.equal(opened.fingerprint(), fingerprint);
  assert.equal(opened.fingerprint(), original.world.fingerprint());
  assert.deepEqual(opened.snapshot(), original.world.snapshot());
  opened.run(500);
  original.world.run(500);
  assert.equal(opened.fingerprint(), original.world.fingerprint());
});

test('an action taken just before sharing is part of the link', () => {
  const original = played(150);
  original.act(canonical(ACTIONS[0]!));
  const recipe = decodeLink(encodeLink(original.recipe()));
  const opened = new World(recipe.settings, recipe.actions).run(recipe.tick);
  assert.equal(opened.run(50).fingerprint(), original.world.run(50).fingerprint());
});

test('canonical actions do not change when encoded again', () => {
  for (const action of ACTIONS) assert.deepEqual(canonical(canonical(action)), canonical(action));
});

test('a hundred actions stay under a thousand characters', () => {
  const recipe = played(100).recipe();
  recipe.actions = Array.from({ length: 100 }, (_, i) => ({ tick: i * 200, action: canonical(ACTIONS[i % 2]!) }));
  recipe.tick = 20_000;
  assert.ok(encodeLink(recipe).length < 1000);
});

test('bad links are refused with a reason', () => {
  const link = encodeLink(played(100).recipe());
  assert.throws(() => decodeLink(link.slice(0, -4)), problem('damaged'));
  assert.throws(() => decodeLink('é!'), problem('damaged'));
  assert.throws(() => decodeLink(''), problem('damaged'));
  assert.throws(() => decodeLink('_w' + link.slice(2)), problem('format'));
  assert.throws(() => decodeLink('Af' + link.slice(2)), problem('rules'));
});

test('a file restores the world, its ancestors and its charts', async () => {
  const original = played();
  const opened = Simulation.open(await decodeFile(await encodeFile(original.save())));
  assert.equal(opened.world.fingerprint(), original.world.fingerprint());
  assert.deepEqual(opened.samples, original.samples);
  const youngest = original.world.id[original.world.count - 1]!;
  const line = original.lineage.ancestors(youngest);
  assert.ok(line.length > 0);
  assert.deepEqual(opened.lineage.ancestors(youngest), line);
  for (let i = 0; i < 300; i++) {
    original.step();
    opened.step();
  }
  assert.equal(opened.world.fingerprint(), original.world.fingerprint());
  // The recipe survives too, so an opened file can still be shared as a link.
  assert.equal(encodeLink(opened.recipe()), encodeLink(original.recipe()));
});

test('a file that is not a saved world is refused', async () => {
  await assert.rejects(decodeFile(new Blob(['hello'])), problem('damaged'));
});

test('frames follow each creature by id across births and deaths', () => {
  const sim = played(500);
  const before = new Map<number, number>();
  for (let i = 0; i < sim.world.count; i++) before.set(sim.world.id[i]!, sim.world.x[i]!);
  const frame = sim.advance(40, null);
  assert.equal(frame.count, sim.world.count);
  for (let i = 0; i < frame.count; i++) {
    const [fromX, , x] = frame.creatures.subarray(i * 20);
    const id = frame.creatures[i * 20 + 16]!;
    assert.equal(fromX, Math.fround(before.get(id) ?? x!));
  }
});
