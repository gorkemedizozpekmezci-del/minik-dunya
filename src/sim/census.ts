import { forSpecies, type Species } from './species.ts';
import type { World } from './world.ts';

/** How many animals of each species there are. */
export function countAnimals(world: World): Record<Species, number> {
  const counts = forSpecies(() => 0);
  for (const { species } of world.animals) counts[species]++;
  return counts;
}
