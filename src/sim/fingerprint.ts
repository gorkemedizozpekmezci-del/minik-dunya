import { ACTIVITIES, DISASTERS, WEATHERS, type World } from './world.ts';
import { GENE_NAMES } from './heredity.ts';
import { SPECIES } from './species.ts';

/** A short code for the complete state of a world: the same code means the same world. */
export function fingerprint(world: World): string {
  let hash = 0x811c_9dc5;
  const add = (value: number) => {
    hash = Math.imul(hash ^ value, 0x0100_0193);
    hash ^= hash >>> 15;
  };
  add(world.tick);
  add(world.width);
  add(world.nextId);
  for (const species of SPECIES) add(world.missingSince[species]);
  add(WEATHERS.indexOf(world.weather));
  add(world.weatherEnds);
  add(world.windDirection);
  add(world.windStrength);
  add(world.moisture);
  add(world.snow);
  add(world.blaze?.at ?? -1);
  add(world.blaze?.burnt ?? 0);
  const { disaster } = world;
  add(world.quietUntil);
  add(disaster ? DISASTERS.indexOf(disaster.kind) : -1);
  if (disaster) {
    const { at, since, until, mark, marked, passed, count } = disaster;
    [at, since, until, mark, marked, passed, count].forEach(add);
  }
  for (const cells of [
    world.terrain,
    world.plants,
    world.dug,
    world.ice,
    world.fire,
    world.embers,
    world.flood,
    world.cracks,
  ]) {
    cells.forEach(add);
  }
  for (const { species, activity, ...numbers } of world.animals) {
    add(SPECIES.indexOf(species));
    add(ACTIVITIES.indexOf(activity));
    add(numbers.id);
    add(numbers.mother);
    add(numbers.generation);
    add(numbers.young);
    for (const name of GENE_NAMES) add(numbers[name]);
    add(numbers.age);
    add(numbers.from);
    add(numbers.at);
    add(numbers.since);
    add(numbers.until);
    add(numbers.facing);
    add(numbers.food);
    add(numbers.water);
    add(numbers.rest);
    add(numbers.other);
    add(numbers.destination);
    add(numbers.breedsAt);
    add(numbers.huntEnds);
    add(numbers.huntsAt);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
