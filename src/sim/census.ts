import type { Species } from './species.ts';
import type { World } from './world.ts';

/** How many animals of each species there are. */
export function countAnimals(world: World): Record<Species, number> {
  return { ...world.counts };
}
