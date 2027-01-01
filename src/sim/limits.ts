/**
 * The version of the rules. The same setup only gives the same world in the same version, so links
 * and files carry it. Raise it whenever a golden test changes after a release.
 */
export const ENGINE_VERSION = 2;

/**
 * Nobody is born into a world that has reached its capacity. `call` is how many cells away hunters hear
 * each other when they look for a partner, and how much further those who fly hear than elsewhere.
 * Where it is 0, hunters on the ground only find those whom they see.
 */
export const WORLD_SIZES = {
  small: { width: 64, height: 40, capacity: 600, call: 0 },
  medium: { width: 96, height: 60, capacity: 600, call: 0 },
  large: { width: 128, height: 80, capacity: 600, call: 0 },
  wide: { width: 192, height: 120, capacity: 800, call: 0 },
  giant: { width: 256, height: 160, capacity: 1200, call: 0 },
  // The same land for fewer animals, so hunters have to call each other. 2.0.0 does not know these two.
  broad: { width: 192, height: 120, capacity: 600, call: 40 },
  vast: { width: 256, height: 160, capacity: 900, call: 40 },
} as const;

export type WorldSize = keyof typeof WORLD_SIZES;

export function cellCount(size: WorldSize): number {
  return WORLD_SIZES[size].width * WORLD_SIZES[size].height;
}

export const MAX_SEED = 0xffff_ffff;
/** No world gets this old: it would take more than half a year at the highest speed. */
export const MAX_TICK = 1_000_000_000;
/** The capacity of the largest world. */
export const MAX_ANIMALS = WORLD_SIZES.giant.capacity;
/** Grass, berries or nuts of a cell. */
export const MAX_PLANTS = 100;
/** A tree with fewer nuts than this is still small. Animals always leave so much of a plant. */
export const SEEDLING = 15;
/** What is left of the holes in a meadow, at first. */
export const MAX_DUG = 100;
/** Food, water and rest of an animal that lacks nothing. */
export const FULL = 10_000;
/** Animals drink when they have less than this. */
export const THIRSTY = 4500;

/** How many ticks a second has at normal speed. */
export const TICKS_PER_SECOND = 10;
/** A day takes two minutes, a season four and a year sixteen. */
export const TICKS_PER_DAY = 1200;
export const DAYS_PER_SEASON = 2;
export const TICKS_PER_SEASON = TICKS_PER_DAY * DAYS_PER_SEASON;
export const DAYS_PER_YEAR = DAYS_PER_SEASON * 4;
export const TICKS_PER_YEAR = TICKS_PER_DAY * DAYS_PER_YEAR;
