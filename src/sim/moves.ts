import type { Place } from './paths.ts';
import { enter, leave } from './presence.ts';
import { TRAITS } from './species.ts';
import type { Activity, Animal, World } from './world.ts';

/** Stays where it is for some ticks. */
export function stay(world: World, animal: Animal, activity: Activity, ticks: number): void {
  animal.activity = activity;
  animal.from = animal.at;
  animal.since = world.tick;
  animal.until = world.tick + ticks;
}

/** Takes one step. Diagonal steps are longer. */
export function move(
  world: World,
  animal: Animal,
  activity: Activity,
  to: number,
  running = false,
): void {
  if (to === animal.at) {
    stay(world, animal, activity, 3);
    return;
  }
  const { walk, run } = TRAITS[animal.species];
  const ticks = running ? run : walk;
  const sideways = (to % world.width) - (animal.at % world.width);
  const upright = Math.abs(to - animal.at) > 1;
  stay(world, animal, activity, sideways !== 0 && upright ? Math.trunc((ticks * 7) / 5) : ticks);
  if (sideways !== 0) animal.facing = sideways > 0 ? 1 : -1;
  leave(world, animal);
  animal.at = to;
  enter(world, animal);
}

/** The place in sight with the highest value above 0. Of equal ones, the closest. */
export function best(places: readonly Place[], value: (place: Place) => number): Place | undefined {
  let found: Place | undefined;
  let highest = 0;
  for (const place of places) {
    const worth = value(place);
    if (worth > highest) {
      highest = worth;
      found = place;
    }
  }
  return found;
}
