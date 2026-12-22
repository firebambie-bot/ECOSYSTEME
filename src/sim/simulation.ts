import { GENE_COUNT, SIZE } from '../engine/genes.ts';
import type { Action, Settings, TimedAction } from '../engine/index.ts';
import { TICKS_PER_SECOND, World, measure } from '../engine/index.ts';
import { RULES } from '../engine/rules.ts';
import { Lineage } from './lineage.ts';
import type { Frame, Recipe, Sample, SavedWorld, Specimen } from './protocol.ts';
import { Field, SAMPLE_EVERY, STRIDE } from './protocol.ts';

/**
 * A running world plus what the display needs around it: ancestors, chart
 * samples and frames. It only reads the engine, so it cannot change a world.
 */
export class Simulation {
  readonly world: World;
  readonly lineage = new Lineage();
  readonly samples: Sample[] = [];
  selected = 0;
  tickMs = 0;

  private unsent: Sample[] = [];
  private beforeCount = 0;
  private readonly beforeId: Float64Array;
  private readonly before: Float64Array[];

  constructor(world: World) {
    this.world = world;
    this.beforeId = new Float64Array(world.id.length);
    this.before = [0, 1, 2, 3].map(() => new Float64Array(world.id.length));
    this.lineage.record(world);
    this.sample();
  }

  static create(settings: Partial<Settings>, actions: readonly TimedAction[]): Simulation {
    return new Simulation(new World(settings, actions));
  }

  static open(saved: SavedWorld): Simulation {
    const sim = new Simulation(World.restore(saved.snapshot));
    sim.lineage.import(saved.ancestors);
    sim.samples.splice(0, Infinity, ...saved.samples);
    sim.unsent = [];
    return sim;
  }

  act(action: Action): void {
    this.world.act(action);
  }

  step(): void {
    this.world.step();
    this.lineage.record(this.world);
    if (this.world.tick % SAMPLE_EVERY === 0) this.sample();
  }

  private sample(): void {
    const { herbivores, carnivores, mean } = measure(this.world);
    const { size, speed, vision, diet, fecundity } = mean;
    const point = { tick: this.world.tick, herbivores, carnivores, size, speed, vision, diet, fecundity };
    this.samples.push(point);
    this.unsent.push(point);
  }

  /** Forgets samples already handed over through `samples`. */
  markSent(): void {
    this.unsent = [];
  }

  recipe(): Recipe {
    const { settings, history, tick } = this.world;
    return {
      settings: { ...settings },
      actions: structuredClone(history),
      tick,
      fingerprint: this.world.fingerprint(),
    };
  }

  save(): SavedWorld {
    return {
      snapshot: this.world.snapshot(),
      ancestors: this.lineage.export(this.world),
      samples: this.samples,
    };
  }

  /** Runs some ticks and describes the movement from start to end. */
  advance(ticks: number, recycle: Frame | null): Frame {
    const { world } = this;
    this.remember();
    for (let i = 0; i < ticks; i++) this.step();
    const creatures = recycle?.creatures ?? new Float32Array(world.id.length * STRIDE);
    const plants = recycle?.plants ?? new Uint8Array(world.plants.length);
    this.describe(creatures);
    for (let c = 0; c < plants.length; c++) {
      plants[c] = Math.min(255, (world.plants[c]! / RULES.plantCapacity) * 255);
    }
    const { herbivores, carnivores } = measure(world);
    const samples = this.unsent;
    this.unsent = [];
    return {
      tick: world.tick, ticks, count: world.count, creatures, plants, drought: world.inDrought,
      herbivores, carnivores, specimen: this.specimen(), samples, tickMs: this.tickMs,
    };
  }

  private remember(): void {
    const { world, before } = this;
    this.beforeCount = world.count;
    this.beforeId.set(world.id.subarray(0, world.count));
    [world.x, world.y, world.dx, world.dy].forEach((col, k) => before[k]!.set(col.subarray(0, world.count)));
  }

  private describe(out: Float32Array): void {
    const { world, before, beforeId } = this;
    let b = 0;
    for (let i = 0; i < world.count; i++) {
      const at = i * STRIDE;
      const id = world.id[i]!;
      // Both lists are sorted by id, so one walk finds every match.
      while (b < this.beforeCount && beforeId[b]! < id) b++;
      const known = b < this.beforeCount && beforeId[b] === id;
      const now = [world.x[i]!, world.y[i]!, world.dx[i]!, world.dy[i]!];
      out[at + Field.fromX] = known ? before[0]![b]! : now[0]!;
      out[at + Field.fromY] = known ? before[1]![b]! : now[1]!;
      out[at + Field.x] = now[0]!;
      out[at + Field.y] = now[1]!;
      out[at + Field.fromDx] = known ? before[2]![b]! : now[2]!;
      out[at + Field.fromDy] = known ? before[3]![b]! : now[3]!;
      out[at + Field.dx] = now[2]!;
      out[at + Field.dy] = now[3]!;
      const g = i * GENE_COUNT;
      for (let k = 0; k < GENE_COUNT; k++) out[at + Field.genes + k] = world.genes[g + k]!;
      out[at + Field.energy] = world.energy[i]! / (RULES.reservePerSize * world.genes[g + SIZE]!);
      out[at + Field.mode] = world.mode[i]!;
      out[at + Field.id] = id;
      out[at + Field.age] = (world.tick - world.bornAt[i]!) / TICKS_PER_SECOND;
      out[at + Field.pace] = world.pace[i]!;
    }
  }

  private specimen(): Specimen | null {
    const { world, selected } = this;
    const known = this.lineage.get(selected);
    if (!known) return null;
    const i = world.id.subarray(0, world.count).indexOf(selected);
    const mean = measure(world).mean;
    return {
      id: selected,
      alive: i >= 0,
      generation: known.generation,
      genes: known.genes,
      energy: i < 0 ? 0 : world.energy[i]! / (RULES.reservePerSize * known.genes[SIZE]!),
      age: i < 0 ? 0 : (world.tick - world.bornAt[i]!) / TICKS_PER_SECOND,
      mode: i < 0 ? 0 : world.mode[i]!,
      ancestors: this.lineage.ancestors(selected),
      mean: [mean.size, mean.speed, mean.vision, mean.diet, mean.fecundity, mean.hue],
    };
  }
}
