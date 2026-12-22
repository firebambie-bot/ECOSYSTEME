import type { Action, Settings, TimedAction } from './actions.ts';
import { DEFAULT_SETTINGS } from './actions.ts';
import { makeFertility } from './fertility.ts';
import {
  DIET, FECUNDITY, GENE_COUNT, SIZE, SPEED, VISION,
  inherit, meatYield, packGenes, plantYield,
} from './genes.ts';
import type { Genes } from './genes.ts';
import { Rng } from './rng.ts';
import {
  DT, MAX_CREATURES, PLANT_CELL, PLANT_GRID, RULES, RULES_VERSION, TICKS_PER_SECOND, WORLD_SIZE,
} from './rules.ts';

export const Mode = { Wander: 0, Graze: 1, Hunt: 2, Flee: 3, Rest: 4 } as const;

/** Cells of the grid used to find neighbours. */
const NEAR_CELL = 100;
const NEAR_GRID = WORLD_SIZE / NEAR_CELL;

/** Directions sampled when looking for plants: unit vectors, no trigonometry. */
const D = 0.7071067811865476;
const LOOK_X = [1, D, 0, -D, -1, -D, 0, D];
const LOOK_Y = [0, D, 1, D, 0, -D, -1, -D];

const FOUNDER_HERBIVORE: Genes = { size: 1, speed: 1, vision: 1, diet: 0.1, fecundity: 2, hue: 0.33 };
const FOUNDER_CARNIVORE: Genes = { size: 1.3, speed: 1.4, vision: 1.3, diet: 0.9, fecundity: 2, hue: 0.02 };

export type DeathCause = 'hunger' | 'age' | 'hunted';

/** A complete, independent copy of a world. */
export interface Snapshot {
  rules: number;
  settings: Settings;
  history: TimedAction[];
  tick: number;
  nextId: number;
  droughtUntil: number;
  births: number;
  deaths: Record<DeathCause, number>;
  rng: Uint32Array;
  plants: Float64Array;
  count: number;
  columns: Record<string, Float64Array>;
}

/**
 * The simulation. It knows nothing about the page, the clock or the display.
 * The same settings and the same dated actions always give the same world.
 *
 * Creatures are stored as columns: creature `i` is entry `i` of each array,
 * for `i < count`. Indices move when creatures die; `id` never does.
 */
export class World {
  readonly settings: Settings;
  /** Every action applied so far or still to come, in order. */
  readonly history: TimedAction[] = [];
  readonly fertility: Float64Array;
  readonly plants: Float64Array;

  tick = 0;
  count = 0;
  births = 0;
  deaths: Record<DeathCause, number> = { hunger: 0, age: 0, hunted: 0 };

  readonly id = column();
  readonly parent = column();
  readonly generation = column();
  readonly bornAt = column();
  readonly diesAt = column();
  readonly x = column();
  readonly y = column();
  /** Unit heading. */
  readonly dx = column();
  readonly dy = column();
  /** Current speed, as a multiple of the speed unit. */
  readonly pace = column();
  readonly energy = column();
  readonly mode = column();
  /** Index of the creature being hunted, or -1. */
  readonly target = column();
  /** Tick until which a hunter digests. */
  readonly fullUntil = column();
  readonly genes = new Float64Array(MAX_CREATURES * GENE_COUNT);

  private readonly rng: Rng;
  private nextId = 1;
  private droughtUntil = 0;
  private nextAction = 0;

  // Scratch space, rebuilt every tick and never part of the state.
  private readonly dead = new Uint8Array(MAX_CREATURES);
  private readonly moved = new Int32Array(MAX_CREATURES);
  private readonly cellStart = new Int32Array(NEAR_GRID * NEAR_GRID + 1);
  private readonly cellItems = new Int32Array(MAX_CREATURES);
  private readonly cellOf = new Int32Array(MAX_CREATURES);

  constructor(settings: Partial<Settings> = {}, actions: readonly TimedAction[] = []) {
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.settings.seed >>>= 0;
    this.rng = new Rng(this.settings.seed);
    this.fertility = makeFertility(this.rng, this.settings.fertility);
    this.plants = this.fertility.map((f) => f * RULES.plantCapacity * 0.7);
    this.found(FOUNDER_HERBIVORE, this.settings.herbivores);
    this.found(FOUNDER_CARNIVORE, this.settings.carnivores);
    for (const { tick, action } of actions) this.schedule(tick, action);
  }

  /** Applies an action before the next tick and records it for replay. */
  act(action: Action): void {
    this.schedule(this.tick, action);
  }

  /** Records an action for a given tick. Actions must come in order. */
  schedule(tick: number, action: Action): void {
    const last = this.history.at(-1);
    if (!Number.isInteger(tick) || tick < this.tick || (last && tick < last.tick)) {
      throw new RangeError(`Action out of order at tick ${tick}`);
    }
    this.history.push({ tick, action: structuredClone(action) });
  }

  run(ticks: number): this {
    for (let i = 0; i < ticks; i++) this.step();
    return this;
  }

  step(): void {
    while (this.history[this.nextAction]?.tick === this.tick) {
      this.apply(this.history[this.nextAction++]!.action);
    }
    this.growPlants();
    this.indexNeighbours();
    const living = this.count;
    for (let i = 0; i < living; i++) {
      if (this.dead[i]) continue;
      if ((this.tick + this.id[i]!) % RULES.senseEvery === 0) this.decide(i);
      this.move(i);
      this.feed(i);
      this.pay(i);
    }
    for (let i = 0; i < living; i++) {
      if (!this.dead[i]) this.breed(i);
    }
    this.removeDead();
    this.tick++;
  }

  // --- Plants -------------------------------------------------------------

  private growPlants(): void {
    if (this.tick < this.droughtUntil) return;
    const { plants, fertility } = this;
    const growth = RULES.plantGrowth * DT;
    const seeding = RULES.plantSeeding * DT;
    for (let c = 0; c < plants.length; c++) {
      const p = plants[c]!;
      const f = fertility[c]!;
      const room = 1 - p / (RULES.plantCapacity * f);
      // Food dropped by a person can exceed the capacity: it then stays put.
      if (room > 0) plants[c] = p + (growth * p + seeding * f) * room;
    }
  }

  // --- Senses and decisions -------------------------------------------------

  private indexNeighbours(): void {
    const { cellStart, cellItems, cellOf, count } = this;
    cellStart.fill(0);
    for (let i = 0; i < count; i++) {
      const c = gridIndex(this.x[i]!, NEAR_CELL, NEAR_GRID) + NEAR_GRID * gridIndex(this.y[i]!, NEAR_CELL, NEAR_GRID);
      cellOf[i] = c;
      cellStart[c + 1]!++;
    }
    for (let c = 0; c < NEAR_GRID * NEAR_GRID; c++) cellStart[c + 1]! += cellStart[c]!;
    // Filling backwards from the end of each cell keeps creatures in index order.
    for (let i = count - 1; i >= 0; i--) cellItems[--cellStart[cellOf[i]! + 1]!] = i;
    // The loop above turned each entry c + 1 into the start of cell c.
    for (let c = 0; c < NEAR_GRID * NEAR_GRID; c++) cellStart[c] = cellStart[c + 1]!;
    cellStart[NEAR_GRID * NEAR_GRID] = count;
  }

  private decide(i: number): void {
    const { genes, x, y } = this;
    const g = i * GENE_COUNT;
    const size = genes[g + SIZE]!, diet = genes[g + DIET]!, speed = genes[g + SPEED]!;
    const px = x[i]!, py = y[i]!;
    const sight = genes[g + VISION]! * RULES.visionUnit;
    const fullness = this.energy[i]! / (RULES.reservePerSize * size);
    const canHunt = fullness < RULES.huntBelow && this.tick >= this.fullUntil[i]!;
    const meat = meatYield(diet) * RULES.huntEfficiency;

    let threat = -1, threatDist2 = sight * sight;
    let prey = -1, preyScore = 0;
    let pushX = 0, pushY = 0;
    const x0 = gridIndex(px - sight, NEAR_CELL, NEAR_GRID), x1 = gridIndex(px + sight, NEAR_CELL, NEAR_GRID);
    const y0 = gridIndex(py - sight, NEAR_CELL, NEAR_GRID), y1 = gridIndex(py + sight, NEAR_CELL, NEAR_GRID);
    for (let cy = y0; cy <= y1; cy++) {
      for (let k = this.cellStart[cy * NEAR_GRID + x0]!; k < this.cellStart[cy * NEAR_GRID + x1 + 1]!; k++) {
        const j = this.cellItems[k]!;
        if (j === i || this.dead[j]) continue;
        const ox = x[j]! - px, oy = y[j]! - py;
        const dist2 = ox * ox + oy * oy;
        if (dist2 > sight * sight) continue;
        if (dist2 < RULES.elbowRoom * RULES.elbowRoom) {
          pushX -= ox / (dist2 + 1);
          pushY -= oy / (dist2 + 1);
        }
        const h = j * GENE_COUNT;
        const otherSize = genes[h + SIZE]!, otherDiet = genes[h + DIET]!;
        if (otherDiet - diet > RULES.preyDietGap) {
          if (dist2 < threatDist2 && size < otherSize * RULES.preySizeRatio) {
            threat = j;
            threatDist2 = dist2;
          }
        } else if (canHunt && diet - otherDiet > RULES.preyDietGap && otherSize < size * RULES.preySizeRatio) {
          const visible = sight * (1 - RULES.cover * this.coverAt(x[j]!, y[j]!));
          if (dist2 > visible * visible) continue;
          // A prey is worth its energy, less if it is far or quick.
          const chance = speed / (speed + genes[h + SPEED]!);
          const score = meat * chance * (this.energy[j]! + RULES.bodyEnergyPerSize * otherSize)
            / (Math.sqrt(dist2) + 20);
          if (score > preyScore) {
            preyScore = score;
            prey = j;
          }
        }
      }
    }

    this.target[i] = -1;
    if (threat >= 0) {
      this.mode[i] = Mode.Flee;
      this.pace[i] = speed;
      this.head(i, px - x[threat]!, py - y[threat]!);
      return;
    }

    // Plants: compare the ground here with samples at three distances.
    const green = plantYield(diet);
    let bestX = 0, bestY = 0;
    let plantScore = fullness < 1 ? (green * this.plantsAt(px, py)) / 20 : 0;
    if (fullness < 1 && green > 0.05) {
      // A varying reach, or siblings would all make the same choices and overlap.
      const reach = sight * this.rng.range(0.6, 1);
      for (let ring = 1; ring <= 3; ring++) {
        const r = (reach * ring) / 3;
        for (let d = 0; d < 8; d++) {
          const lx = LOOK_X[d]! * r, ly = LOOK_Y[d]! * r;
          const score = (green * this.plantsAt(px + lx, py + ly)) / (r + 20);
          if (score > plantScore) {
            plantScore = score;
            bestX = lx;
            bestY = ly;
          }
        }
      }
    }

    if (prey >= 0 && preyScore > plantScore) {
      this.mode[i] = Mode.Hunt;
      this.target[i] = prey;
      this.pace[i] = speed;
    } else if (plantScore > 0.01) {
      this.mode[i] = Mode.Graze;
      const here = bestX === 0 && bestY === 0;
      this.pace[i] = speed * RULES.cruise;
      if (!here) this.head(i, bestX, bestY);
      else if (pushX === 0 && pushY === 0) this.pace[i] = 0;
      else {
        // Feeding shoulder to shoulder: shuffle apart while eating.
        this.pace[i] = speed * RULES.shuffle;
        this.head(i, pushX, pushY);
      }
    } else if (!canHunt && meat > 0.05) {
      // A fed hunter rests: it spends less and leaves its prey in peace.
      this.mode[i] = Mode.Rest;
      this.pace[i] = 0;
    } else {
      this.mode[i] = Mode.Wander;
      this.pace[i] = speed * RULES.cruise;
      this.head(i, this.dx[i]! + this.rng.range(-0.5, 0.5), this.dy[i]! + this.rng.range(-0.5, 0.5));
    }
  }

  private plantsAt(px: number, py: number): number {
    if (px < 0 || py < 0 || px >= WORLD_SIZE || py >= WORLD_SIZE) return 0;
    return this.plants[plantIndex(px, py)]!;
  }

  /** How much the plants at a point hide a prey, from 0 to 1. */
  private coverAt(px: number, py: number): number {
    const p = this.plantsAt(px, py) / RULES.plantCapacity;
    return p < 1 ? p : 1;
  }

  private head(i: number, vx: number, vy: number): void {
    const length = Math.sqrt(vx * vx + vy * vy);
    if (length < 1e-9) return;
    this.dx[i] = vx / length;
    this.dy[i] = vy / length;
  }

  // --- Acting ---------------------------------------------------------------

  private move(i: number): void {
    const prey = this.target[i]!;
    if (prey >= 0) this.head(i, this.x[prey]! - this.x[i]!, this.y[prey]! - this.y[i]!);
    const step = this.pace[i]! * RULES.speedUnit * DT;
    if (step === 0) return;
    let nx = this.x[i]! + this.dx[i]! * step;
    let ny = this.y[i]! + this.dy[i]! * step;
    if (nx < 0 || nx >= WORLD_SIZE) {
      nx = nx < 0 ? 0 : EDGE;
      this.dx[i] = -this.dx[i]!;
    }
    if (ny < 0 || ny >= WORLD_SIZE) {
      ny = ny < 0 ? 0 : EDGE;
      this.dy[i] = -this.dy[i]!;
    }
    this.x[i] = nx;
    this.y[i] = ny;
  }

  private feed(i: number): void {
    const g = i * GENE_COUNT;
    const size = this.genes[g + SIZE]!, diet = this.genes[g + DIET]!;
    const room = RULES.reservePerSize * size - this.energy[i]!;
    if (room <= 0) return;

    if (this.mode[i] === Mode.Graze) {
      const cell = plantIndex(this.x[i]!, this.y[i]!);
      const green = plantYield(diet);
      if (green <= 0) return;
      const bite = Math.min(RULES.bitePerSize * size * DT, this.plants[cell]!, room / green);
      this.plants[cell]! -= bite;
      this.energy[i]! += bite * green;
      return;
    }

    const prey = this.target[i]!;
    // Another hunter may have caught it earlier in this same tick.
    if (prey < 0 || this.dead[prey]) return;
    const ox = this.x[prey]! - this.x[i]!, oy = this.y[prey]! - this.y[i]!;
    const reach = RULES.reachBase + RULES.reachPerSize * size;
    if (ox * ox + oy * oy > reach * reach) return;
    const body = RULES.bodyEnergyPerSize * this.genes[prey * GENE_COUNT + SIZE]!;
    const meal = (this.energy[prey]! + body) * RULES.huntEfficiency * meatYield(diet);
    this.energy[i]! += Math.min(meal, room);
    this.fullUntil[i] = this.tick + RULES.digestion * TICKS_PER_SECOND;
    this.mode[i] = Mode.Rest;
    this.pace[i] = 0;
    this.kill(prey, 'hunted');
  }

  private pay(i: number): void {
    const g = i * GENE_COUNT;
    const size = this.genes[g + SIZE]!, speed = this.genes[g + SPEED]!, vision = this.genes[g + VISION]!;
    const pace = this.pace[i]!;
    const cost = RULES.existenceCost
      + RULES.bodyCost * size * Math.sqrt(size)
      + RULES.moveCost * size * pace * pace
      + RULES.muscleCost * speed * speed
      + RULES.visionCost * vision * vision;
    this.energy[i]! -= cost * DT;
    if (this.energy[i]! <= 0) this.kill(i, 'hunger');
    else if (this.tick >= this.diesAt[i]!) this.kill(i, 'age');
  }

  // --- Birth and death ------------------------------------------------------

  private breed(i: number): void {
    const g = i * GENE_COUNT;
    const size = this.genes[g + SIZE]!;
    if (this.energy[i]! < RULES.breedAbove * RULES.reservePerSize * size) return;
    if (this.tick - this.bornAt[i]! < RULES.adultAge * TICKS_PER_SECOND) return;
    // A fecundity of 2.3 means two young, and a third one time in three or so.
    const litter = Math.floor(this.genes[g + FECUNDITY]! + this.rng.next());
    if (this.count + litter > MAX_CREATURES) return;
    if (this.crowded(i)) return;
    const given = this.energy[i]! * RULES.breedShare;
    this.energy[i]! -= given;
    const share = (given * (1 - RULES.breedLoss)) / litter;
    for (let n = 0; n < litter; n++) {
      const child = this.spawn(this.x[i]!, this.y[i]!, this.genes, g);
      const reserve = RULES.reservePerSize * this.genes[child * GENE_COUNT + SIZE]!;
      this.energy[child] = Math.min(share, reserve);
      this.parent[child] = this.id[i]!;
      this.generation[child] = this.generation[i]! + 1;
      this.births++;
    }
  }

  /**
   * The more meat a creature eats, the more prey it needs around it, for itself
   * and for each rival, before it breeds. Without this, hunters multiply until
   * they have eaten everything.
   */
  private crowded(i: number): boolean {
    const diet = this.genes[i * GENE_COUNT + DIET]!;
    const radius = RULES.territory * diet;
    const need = RULES.preyPerHunter * meatYield(diet);
    const px = this.x[i]!, py = this.y[i]!;
    const x0 = gridIndex(px - radius, NEAR_CELL, NEAR_GRID), x1 = gridIndex(px + radius, NEAR_CELL, NEAR_GRID);
    const y0 = gridIndex(py - radius, NEAR_CELL, NEAR_GRID), y1 = gridIndex(py + radius, NEAR_CELL, NEAR_GRID);
    let rivals = 0, game = 0;
    for (let cy = y0; cy <= y1; cy++) {
      for (let k = this.cellStart[cy * NEAR_GRID + x0]!; k < this.cellStart[cy * NEAR_GRID + x1 + 1]!; k++) {
        const j = this.cellItems[k]!;
        if (j === i || this.dead[j]) continue;
        const ox = this.x[j]! - px, oy = this.y[j]! - py;
        if (ox * ox + oy * oy > radius * radius) continue;
        if (this.genes[j * GENE_COUNT + DIET]! < diet - RULES.preyDietGap) game++;
        else if (++rivals > RULES.rivals) return true;
      }
    }
    return (rivals + 1) * need > game + 1;
  }

  /** Adds a creature with mutated copies of the given genes. */
  private spawn(px: number, py: number, genes: Float64Array, at: number): number {
    const i = this.count++;
    const rng = this.rng;
    inherit(genes, at, this.genes, i * GENE_COUNT, rng, this.settings.mutation);
    this.id[i] = this.nextId++;
    this.parent[i] = 0;
    this.generation[i] = 0;
    this.bornAt[i] = this.tick;
    const life = RULES.lifespan * (1 + rng.range(-RULES.lifespanSpread, RULES.lifespanSpread));
    this.diesAt[i] = this.tick + Math.floor(life * TICKS_PER_SECOND);
    this.x[i] = px;
    this.y[i] = py;
    this.dx[i] = 1;
    this.dy[i] = 0;
    this.head(i, rng.range(-1, 1), rng.range(-1, 1));
    this.pace[i] = 0;
    this.energy[i] = 0;
    this.mode[i] = Mode.Wander;
    this.target[i] = -1;
    this.fullUntil[i] = 0;
    this.dead[i] = 0;
    return i;
  }

  /** Places founders of a species, half fed and already of varied ages. */
  private found(genes: Genes, count: number, cx?: number, cy?: number): void {
    const packed = packGenes(genes);
    for (let n = 0; n < count && this.count < MAX_CREATURES; n++) {
      const px = cx === undefined ? this.rng.range(0, WORLD_SIZE) : clamp(cx + this.rng.range(-40, 40));
      const py = cy === undefined ? this.rng.range(0, WORLD_SIZE) : clamp(cy + this.rng.range(-40, 40));
      const i = this.spawn(px, py, packed, 0);
      this.energy[i] = RULES.reservePerSize * this.genes[i * GENE_COUNT + SIZE]! * 0.6;
      this.diesAt[i]! -= Math.floor(this.rng.range(0, RULES.lifespan * 0.5) * TICKS_PER_SECOND);
    }
  }

  private kill(i: number, cause: DeathCause): void {
    this.dead[i] = 1;
    this.deaths[cause]++;
  }

  private removeDead(): void {
    const { moved, dead, target } = this;
    const before = this.count;
    let kept = 0;
    for (let i = 0; i < before; i++) moved[i] = dead[i] ? -1 : kept++;
    if (kept < before) {
      for (const col of this.columns()) {
        for (let i = 0; i < before; i++) if (moved[i]! >= 0) col[moved[i]!] = col[i]!;
      }
      for (let i = 0; i < before; i++) {
        const to = moved[i]! * GENE_COUNT;
        if (to >= 0 && moved[i] !== i) this.genes.copyWithin(to, i * GENE_COUNT, (i + 1) * GENE_COUNT);
      }
      this.count = kept;
      for (let i = 0; i < kept; i++) {
        if (target[i]! < 0) continue;
        target[i] = moved[target[i]!]!;
        // The prey was taken by someone else: stop until the next look around.
        if (target[i]! < 0) this.pace[i] = 0;
      }
    }
    dead.fill(0, 0, before);
  }

  // --- Actions --------------------------------------------------------------

  private apply(action: Action): void {
    switch (action.type) {
      case 'food':
        for (let c = 0; c < this.plants.length; c++) {
          const ox = ((c % PLANT_GRID) + 0.5) * PLANT_CELL - action.x;
          const oy = (Math.floor(c / PLANT_GRID) + 0.5) * PLANT_CELL - action.y;
          if (ox * ox + oy * oy <= action.radius * action.radius) {
            this.plants[c] = Math.max(this.plants[c]!, RULES.plantCapacity);
          }
        }
        break;
      case 'drought':
        this.droughtUntil = Math.max(
          this.droughtUntil, this.tick + Math.round(action.duration * TICKS_PER_SECOND));
        break;
      case 'species':
        this.found(action.genes, action.count, action.x, action.y);
        break;
    }
  }

  get inDrought(): boolean {
    return this.tick < this.droughtUntil;
  }

  // --- State ----------------------------------------------------------------

  private columns(): Float64Array[] {
    return COLUMNS.map((name) => this[name]);
  }

  /**
   * Fingerprint of the whole state. Two worlds with the same fingerprint are,
   * for all practical purposes, identical down to the last bit.
   */
  fingerprint(): string {
    let h = 0x811c9dc5;
    const mix = (data: Float64Array | Uint32Array): void => {
      const words = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4);
      for (let i = 0; i < words.length; i++) {
        h = Math.imul(h ^ words[i]!, 0x01000193);
        h ^= h >>> 15;
      }
    };
    mix(Float64Array.of(this.tick, this.count, this.nextId, this.droughtUntil));
    mix(this.rng.state);
    mix(this.plants);
    for (const col of this.columns()) mix(col.subarray(0, this.count));
    mix(this.genes.subarray(0, this.count * GENE_COUNT));
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  snapshot(): Snapshot {
    const columns: Record<string, Float64Array> = {
      genes: this.genes.slice(0, this.count * GENE_COUNT),
    };
    for (const name of COLUMNS) columns[name] = this[name].slice(0, this.count);
    return {
      rules: RULES_VERSION,
      settings: { ...this.settings },
      history: structuredClone(this.history),
      tick: this.tick,
      nextId: this.nextId,
      droughtUntil: this.droughtUntil,
      births: this.births,
      deaths: { ...this.deaths },
      rng: this.rng.state.slice(),
      plants: this.plants.slice(),
      count: this.count,
      columns,
    };
  }

  static restore(saved: Snapshot): World {
    if (saved.rules !== RULES_VERSION) {
      throw new Error(`Snapshot uses rules version ${saved.rules}, this engine runs ${RULES_VERSION}`);
    }
    // Rebuilding from the seed gives back the fertility map.
    const world = new World({ ...saved.settings, herbivores: 0, carnivores: 0 });
    Object.assign(world.settings, saved.settings);
    world.history.push(...structuredClone(saved.history));
    world.nextAction = saved.history.findIndex((entry) => entry.tick >= saved.tick);
    if (world.nextAction < 0) world.nextAction = saved.history.length;
    world.tick = saved.tick;
    world.nextId = saved.nextId;
    world.droughtUntil = saved.droughtUntil;
    world.births = saved.births;
    world.deaths = { ...saved.deaths };
    world.rng.state.set(saved.rng);
    world.plants.set(saved.plants);
    world.count = saved.count;
    world.genes.set(saved.columns.genes!);
    for (const name of COLUMNS) world[name].set(saved.columns[name]!);
    return world;
  }
}

const COLUMNS = [
  'id', 'parent', 'generation', 'bornAt', 'diesAt', 'x', 'y', 'dx', 'dy',
  'pace', 'energy', 'mode', 'target', 'fullUntil',
] as const;

/** Largest position still inside the world. */
const EDGE = WORLD_SIZE - 1e-6;

function column(): Float64Array {
  return new Float64Array(MAX_CREATURES);
}

function clamp(v: number): number {
  return v < 0 ? 0 : v > EDGE ? EDGE : v;
}

function gridIndex(v: number, cell: number, cells: number): number {
  const c = Math.floor(v / cell);
  return c < 0 ? 0 : c >= cells ? cells - 1 : c;
}

function plantIndex(px: number, py: number): number {
  return Math.floor(py / PLANT_CELL) * PLANT_GRID + Math.floor(px / PLANT_CELL);
}
