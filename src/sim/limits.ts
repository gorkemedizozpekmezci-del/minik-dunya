/**
 * The version of the rules. The same setup only gives the same world in the same version, so links
 * and files carry it. Raise it whenever a golden test changes after a release.
 */
export const ENGINE_VERSION = 1;

export const WORLD_SIZES = {
  small: { width: 64, height: 40 },
  medium: { width: 96, height: 60 },
  large: { width: 128, height: 80 },
} as const;

export type WorldSize = keyof typeof WORLD_SIZES;

export function cellCount(size: WorldSize): number {
  return WORLD_SIZES[size].width * WORLD_SIZES[size].height;
}

export const MAX_SEED = 0xffff_ffff;
/** No world gets this old: it would take more than half a year at the highest speed. */
export const MAX_TICK = 1_000_000_000;
/** Nobody is born into a world that is this full. */
export const MAX_ANIMALS = 600;
/** Grass or berries of a cell. */
export const MAX_PLANTS = 100;
/** Food, water and rest of an animal that lacks nothing. */
export const FULL = 10_000;

/** How many ticks a second has at normal speed, and a year in the life of an animal. */
export const TICKS_PER_SECOND = 10;
export const TICKS_PER_YEAR = 600;
