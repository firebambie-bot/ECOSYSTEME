/**
 * Every number that shapes the ecosystem. Changing any of them changes the
 * worlds that existing links replay, so bump RULES_VERSION when you do.
 */
export const RULES_VERSION = 1;

export const TICKS_PER_SECOND = 20;
export const DT = 1 / TICKS_PER_SECOND;

export const WORLD_SIZE = 2000;
/** Side of the plant grid, in cells. */
export const PLANT_GRID = 100;
export const PLANT_CELL = WORLD_SIZE / PLANT_GRID;

/** Births stop at this population. Reaching it counts as an explosion. */
export const MAX_CREATURES = 4000;

export const RULES = {
  // Energy
  reservePerSize: 100,
  existenceCost: 0.2,
  bodyCost: 0.4,
  moveCost: 0.5,
  muscleCost: 0.1,
  visionCost: 0.15,

  // Movement and senses, in world units
  speedUnit: 40,
  visionUnit: 100,
  /** Fraction of top speed used when nothing is urgent. */
  cruise: 0.5,
  /** Closer than this, creatures that feed step away from each other... */
  elbowRoom: 16,
  /** ...at this fraction of their top speed. */
  shuffle: 0.25,
  /** Each creature looks around once every this many ticks. */
  senseEvery: 5,

  // Plants
  plantCapacity: 30,
  plantGrowth: 0.08,
  /** Regrowth floor per second at fertility 1, so bare ground recovers. */
  plantSeeding: 0.02,
  bitePerSize: 4,

  // Hunting
  /** A hunter only takes prey smaller than this times its own size. */
  preySizeRatio: 1.2,
  /** Prey must be more herbivorous than the hunter by at least this much. */
  preyDietGap: 0.25,
  /**
   * Share of a hunter's sight that lush plants take away. Few herbivores means
   * tall plants and safe hiding places, which lets their numbers recover.
   */
  cover: 0.7,
  huntEfficiency: 0.9,
  bodyEnergyPerSize: 20,
  /** Seconds a hunter needs to digest before it can hunt again. */
  digestion: 10,
  reachBase: 3,
  reachPerSize: 3,
  /** Hunters above this share of their reserve leave prey alone. */
  huntBelow: 0.85,

  // Life cycle
  adultAge: 20,
  breedAbove: 0.8,
  breedShare: 0.5,
  breedLoss: 0.2,
  /**
   * Around a pure carnivore that wants to breed: radius it surveys, prey it
   * wants for itself and for each rival, and most rivals it accepts.
   */
  territory: 300,
  preyPerHunter: 35,
  rivals: 2,
  lifespan: 240,
  lifespanSpread: 0.2,
  mutation: 0.05,
};
