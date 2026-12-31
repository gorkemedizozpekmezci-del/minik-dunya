import { cell } from './cells.ts';
import { QUAKE_REACH } from './disasters.ts';
import { isSinking } from './flood.ts';
import { best, move, stay } from './moves.ts';
import { distanceBetween, findWay, lookAround } from './paths.ts';
import { THIRSTY } from './limits.ts';
import { Draw, draw } from './random.ts';
import { TRAITS } from './species.ts';
import { Terrain } from './terrain.ts';
import type { Animal, World } from './world.ts';

/** All animals keep more than so many steps between them and a fire. */
const FIRE_FEAR = 3;
const FAR_FROM_FIRE = 8;
const FLIGHT_REACH = 4;
const SEARCH_REACH = 7;

/** From so far away they run from a tornado. It takes along whoever is next to it. */
const TORNADO_FEAR = 3;
const TORNADO_REACH = 1;
/** It drops them so many cells away, at least and at most. */
const THROW = { least: 2, most: 4 } as const;
/** Lightning frightens those who are this close, for so many ticks. */
const BOLT_FEAR = 5;
const BOLT_TICKS = 12;
/** In a blizzard, it is calm this close to a tree. */
const SHELTER = 2;
const SHELTER_TICKS = 20;

/** Runs from a fire or a disaster that is close, before anything else. */
export function escape(world: World, key: number, animal: Animal): boolean {
  if (world.blaze && escapeFire(world, key, animal)) return true;
  return world.disaster !== null && escapeDisaster(world, key, animal);
}

/** Runs from a fire that is close, if there is a safer place. */
function escapeFire(world: World, key: number, animal: Animal): boolean {
  const here = cell(world.fireDistance, animal.at);
  if (here > FIRE_FEAR || TRAITS[animal.species].lives === 'water') return false;
  const refuge = best(
    lookAround(world, key, animal.id, FLIGHT_REACH),
    ({ at, distance }) => 1 + Math.min(FAR_FROM_FIRE, cell(world.fireDistance, at)) * 4 - distance,
  );
  if (!refuge || refuge.distance === 0) return false;
  animal.other = 0;
  move(world, animal, 'escape', refuge.first, true);
  return true;
}

function escapeDisaster(world: World, key: number, animal: Animal): boolean {
  const { disaster, tick } = world;
  const { lives } = TRAITS[animal.species];
  if (!disaster || lives === 'water') return false;
  if (disaster.kind === 'flood') return lives === 'land' && climb(world, key, animal);
  // Nothing of the rest gets into a den.
  if (animal.activity === 'hibernate') return false;
  const distance = distanceBetween(world, animal.at, disaster.at);
  switch (disaster.kind) {
    case 'tornado':
      if (distance <= TORNADO_REACH && carryAway(world, key, animal)) return true;
      return distance <= TORNADO_FEAR && runFrom(world, key, animal, disaster.at);
    case 'quake':
      return distance <= QUAKE_REACH && runFrom(world, key, animal, disaster.at);
    case 'storm': {
      const { mark, marked, count } = disaster;
      const recent = count > 0 && tick - marked <= BOLT_TICKS;
      const close = distanceBetween(world, animal.at, mark) <= BOLT_FEAR;
      return recent && close && runFrom(world, key, animal, mark);
    }
    case 'blizzard':
      return false;
  }
}

function runFrom(world: World, key: number, animal: Animal, danger: number): boolean {
  const refuge = best(
    lookAround(world, key, animal.id, FLIGHT_REACH),
    ({ at, distance }) => 1 + distanceBetween(world, at, danger) * 4 - distance,
  );
  if (!refuge || refuge.distance === 0) return false;
  animal.other = 0;
  move(world, animal, 'escape', refuge.first, true);
  return true;
}

/** Leaves the land that the flood is going to take. The water waits for the last one. */
function climb(world: World, key: number, animal: Animal): boolean {
  if (!isSinking(world, animal.at)) return false;
  const refuge = best(lookAround(world, key, animal.id, SEARCH_REACH), ({ at, distance }) =>
    isSinking(world, at)
      ? 1 + Math.trunc(cell(world.heights, at) / 20) - distance
      : 200 - distance * 8 - cell(world.crowd, at),
  );
  if (!refuge || refuge.distance === 0) return false;
  animal.other = 0;
  move(world, animal, 'seek', refuge.first, true);
  return true;
}

/**
 * A tornado takes an animal along, and drops it where it could also have walked to. So nobody gets to
 * a place without a way back.
 */
function carryAway(world: World, key: number, animal: Animal): boolean {
  const places = lookAround(world, key, animal.id, THROW.most).filter(
    ({ distance }) => distance >= THROW.least,
  );
  const place = places[draw(key, animal.id, Draw.thrown, Math.max(1, places.length))];
  if (!place) return false;
  animal.other = 0;
  animal.destination = place.at;
  return flyOn(world, animal, place.first);
}

function flyOn(world: World, animal: Animal, to: number): boolean {
  move(world, animal, 'blown', to, true);
  animal.until = world.tick + 2;
  return true;
}

/** Goes on through the air until it is dropped. */
export function isCarried(world: World, key: number, animal: Animal): boolean {
  if (animal.activity !== 'blown' || animal.at === animal.destination) return false;
  const way = findWay(world, key, animal.id, THROW.most + 1, animal.destination);
  return way !== undefined && flyOn(world, animal, way.first);
}

/** Whether the cold wind of a blizzard gets to an animal. */
export function isExposed(world: World, { species, at, activity }: Animal): boolean {
  if (world.disaster?.kind !== 'blizzard' || activity === 'hibernate') return false;
  const { lives } = TRAITS[species];
  return (lives === 'land' || lives === 'air') && !isSheltered(world, at);
}

function isSheltered({ terrain, width, height }: World, at: number): boolean {
  const x = at % width;
  const y = Math.trunc(at / width);
  const right = Math.min(width - 1, x + SHELTER);
  const bottom = Math.min(height - 1, y + SHELTER);
  for (let ny = Math.max(0, y - SHELTER); ny <= bottom; ny++) {
    for (let nx = Math.max(0, x - SHELTER); nx <= right; nx++) {
      if (terrain[ny * width + nx] === Terrain.tree) return true;
    }
  }
  return false;
}

/** Waits for the end of a blizzard below trees, if there are any. */
export function takeShelter(world: World, key: number, animal: Animal): boolean {
  if (world.disaster?.kind !== 'blizzard') return false;
  const { lives, hungry } = TRAITS[animal.species];
  if (lives !== 'land' && lives !== 'air') return false;
  // Whoever lacks something goes on looking for it.
  if (animal.food < hungry || animal.water < THIRSTY) return false;
  if (isSheltered(world, animal.at)) {
    stay(world, animal, 'shelter', SHELTER_TICKS);
    return true;
  }
  // The closest ones come first.
  const place = lookAround(world, key, animal.id, SEARCH_REACH).find(({ at }) =>
    isSheltered(world, at),
  );
  if (!place) return false;
  move(world, animal, 'seek', place.first);
  return true;
}
