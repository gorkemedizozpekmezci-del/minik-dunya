import { cell } from './cells.ts';
import { FULL, MAX_ANIMALS } from './limits.ts';
import { distanceBetween, lookAround, type Place } from './paths.ts';
import { Draw, draw } from './random.ts';
import { HUNTERS, TRAITS, type Species } from './species.ts';
import { NO_WATER, Terrain } from './terrain.ts';
import { addAnimal, removeAnimal, type Activity, type Animal, type World } from './world.ts';

/** Animals drink and sleep when they have less than this. */
const THIRSTY = 4500;
const TIRED = 2500;
/** They go on until they have this much. */
const SATISFIED = 9500;

/** What an animal leaves of a plant, so that it can grow again. */
const PLANTS_LEFT = 15;
const BITE = 5;
/** Food from one unit. */
const GRASS_FOOD = 25;
const BERRY_FOOD = 50;
const BITE_TICKS = 4;
const SIP_TICKS = 4;
const SIP = 1200;
const NAP_TICKS = 8;
const NAP = 400;

/** Prey runs from a hunt from afar, and from any other hunter only when it is close. */
const TOO_CLOSE = 2;
const FLIGHT_REACH = 4;
/** All animals keep more than so many steps between them and a fire. */
const FIRE_FEAR = 3;
const FAR_FROM_FIRE = 8;

const HUNT_TICKS = 70;
const HUNT_PAUSE = 120;
/** From this far away a hunter runs. */
const RUSH_DISTANCE = 5;
/** In percent, for each time that a hunter gets next to its prey. */
const CATCH_CHANCE = 30;
const MEAL = 6000;
const MEAL_TICKS = 25;
/** Others eat with a hunter when they are this close. */
const SHARE_REACH = 10;

const COURT_TICKS = 20;
const FOLLOW_DISTANCE = 2;
const HERD_DISTANCE = 4;
const WANDER_REACH = 5;
const SEARCH_REACH = 7;

export function isAdult(animal: Animal): boolean {
  return animal.age >= TRAITS[animal.species].adultAge;
}

/** What `animal` does next, now that it has finished what it was doing. */
export function decide(world: World, key: number, animal: Animal): void {
  if (world.blaze && escape(world, key, animal)) return;
  if (HUNTERS[animal.species].length > 0 && flee(world, key, animal)) return;
  if (goOn(world, animal)) return;
  if (satisfyNeed(world, key, animal)) return;
  if (court(world, key, animal)) return;
  if (followMother(world, key, animal)) return;
  if (joinHerd(world, key, animal)) return;
  wander(world, key, animal);
}

/** Stays where it is for some ticks. */
function stay(world: World, animal: Animal, activity: Activity, ticks: number): void {
  animal.activity = activity;
  animal.from = animal.at;
  animal.since = world.tick;
  animal.until = world.tick + ticks;
}

/** Takes one step. Diagonal steps are longer. */
function move(world: World, animal: Animal, activity: Activity, to: number, running = false): void {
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
  world.crowd[animal.at] = cell(world.crowd, animal.at) - 1;
  world.crowd[to] = cell(world.crowd, to) + 1;
  animal.at = to;
}

/** The place in sight with the highest value above 0. Of equal ones, the closest. */
function best(places: readonly Place[], value: (place: Place) => number): Place | undefined {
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

/** The closest animal of some species that matches. */
function closest(
  world: World,
  animal: Animal,
  species: readonly Species[],
  reach: number,
  matches: (other: Animal, distance: number) => boolean,
): Animal | undefined {
  let found: Animal | undefined;
  let nearest = reach + 1;
  for (const other of world.animals) {
    if (other === animal || !species.includes(other.species)) continue;
    const distance = distanceBetween(world, animal.at, other.at);
    if (distance < nearest && world.byId.has(other.id) && matches(other, distance)) {
      nearest = distance;
      found = other;
    }
  }
  return found;
}

/** Runs from a fire that is close, if there is a safer place. */
export function escape(world: World, key: number, animal: Animal): boolean {
  const here = cell(world.fireDistance, animal.at);
  if (here > FIRE_FEAR) return false;
  const refuge = best(
    lookAround(world, key, animal.id, FLIGHT_REACH),
    ({ at, distance }) => 1 + Math.min(FAR_FROM_FIRE, cell(world.fireDistance, at)) * 4 - distance,
  );
  if (!refuge || refuge.distance === 0) return false;
  animal.other = 0;
  move(world, animal, 'escape', refuge.first, true);
  return true;
}

function flee(world: World, key: number, animal: Animal): boolean {
  const { sight } = TRAITS[animal.species];
  const hunter = closest(
    world,
    animal,
    HUNTERS[animal.species],
    sight,
    (other, distance) => other.activity === 'hunt' || distance <= TOO_CLOSE,
  );
  if (!hunter) return false;
  const refuge = best(
    lookAround(world, key, animal.id, FLIGHT_REACH),
    ({ at, distance }) => distanceBetween(world, at, hunter.at) * 4 - distance,
  );
  animal.other = hunter.id;
  move(world, animal, 'flee', refuge?.first ?? animal.at, true);
  return true;
}

/** Finishes a meal, a drink or a sleep before it does something else. */
function goOn(world: World, animal: Animal): boolean {
  if (animal.activity === 'drink' && animal.water < SATISFIED) return drink(world, animal);
  const eating = animal.activity === 'graze' || animal.activity === 'pick';
  if (eating && animal.food < SATISFIED) return feed(world, animal);
  if (animal.activity === 'rest' && animal.rest < SATISFIED) {
    animal.rest = Math.min(FULL, animal.rest + NAP);
    stay(world, animal, 'rest', NAP_TICKS);
    return true;
  }
  return false;
}

function drink(world: World, animal: Animal): boolean {
  if (cell(world.waterDistance, animal.at) !== 1) return false;
  animal.water = Math.min(FULL, animal.water + SIP);
  const { width } = world;
  const x = animal.at % width;
  if (x > 0 && cell(world.waterDistance, animal.at - 1) === 0) animal.facing = -1;
  else if (x < width - 1 && cell(world.waterDistance, animal.at + 1) === 0) animal.facing = 1;
  stay(world, animal, 'drink', SIP_TICKS);
  return true;
}

/** How much food an animal gets from each unit of what grows on a cell. */
function foodAt(world: World, { species }: Animal, at: number): number {
  const kind = cell(world.terrain, at);
  if (kind === Terrain.meadow) return TRAITS[species].grass ? GRASS_FOOD : 0;
  return kind === Terrain.bush && TRAITS[species].berries ? BERRY_FOOD : 0;
}

/** Eats some of the plants where it is. */
function feed(world: World, animal: Animal): boolean {
  const { at } = animal;
  const food = foodAt(world, animal, at);
  const eaten = Math.min(BITE, cell(world.plants, at) - PLANTS_LEFT);
  if (eaten <= 0 || food === 0) return false;
  world.plants[at] = cell(world.plants, at) - eaten;
  animal.food = Math.min(FULL, animal.food + eaten * food);
  stay(world, animal, cell(world.terrain, at) === Terrain.bush ? 'pick' : 'graze', BITE_TICKS);
  return true;
}

/** Takes care of what the animal lacks most, if it lacks anything. */
function satisfyNeed(world: World, key: number, animal: Animal): boolean {
  const { hungry } = TRAITS[animal.species];
  const needs = [
    { missing: THIRSTY - animal.water, act: () => findWater(world, key, animal) },
    { missing: hungry - animal.food, act: () => findFood(world, key, animal) },
    { missing: TIRED - animal.rest, act: () => fallAsleep(world, animal) },
  ];
  return needs
    .filter(({ missing }) => missing > 0)
    .sort((a, b) => b.missing - a.missing)
    .some(({ act }) => act());
}

function fallAsleep(world: World, animal: Animal): boolean {
  stay(world, animal, 'rest', NAP_TICKS);
  return true;
}

function findWater(world: World, key: number, animal: Animal): boolean {
  if (drink(world, animal)) return true;
  const here = cell(world.waterDistance, animal.at);
  if (here === NO_WATER) return false;
  const next = best(
    lookAround(world, key, animal.id, 1),
    ({ at }) => (here - cell(world.waterDistance, at)) * 8 - cell(world.crowd, at),
  );
  move(world, animal, 'toWater', next?.at ?? animal.at);
  return true;
}

function findFood(world: World, key: number, animal: Animal): boolean {
  const { grass, berries } = TRAITS[animal.species];
  return hunt(world, key, animal) || ((grass || berries) && forage(world, key, animal));
}

function forage(world: World, key: number, animal: Animal): boolean {
  const place = best(
    lookAround(world, key, animal.id, SEARCH_REACH),
    ({ at, distance }) =>
      Math.trunc(
        ((cell(world.plants, at) - PLANTS_LEFT - BITE) * 4 * foodAt(world, animal, at)) /
          (distance + 2),
      ) - (distance > 0 ? cell(world.crowd, at) * 200 : 0),
  );
  if (!place) return false;
  if (place.distance === 0) return feed(world, animal);
  move(world, animal, 'forage', place.first);
  return true;
}

function hunt(world: World, key: number, animal: Animal): boolean {
  if (!isAdult(animal) || world.tick < animal.huntsAt) return false;
  const { sight, prey: wanted } = TRAITS[animal.species];
  if (wanted.length === 0) return false;
  if (animal.activity !== 'hunt') animal.huntEnds = world.tick + HUNT_TICKS;
  if (world.tick >= animal.huntEnds) {
    // Out of breath. The prey got away.
    animal.huntsAt = world.tick + HUNT_PAUSE;
    return false;
  }
  let prey: Animal | undefined;
  for (const species of wanted) prey ??= closest(world, animal, [species], sight, () => true);
  if (!prey) return false;
  const way = lookAround(world, key, animal.id, sight + 3).find(({ at }) => at === prey.at);
  if (!way) return false;
  animal.other = prey.id;
  if (way.distance <= 1 && draw(key, animal.id, Draw.catch, 100) < CATCH_CHANCE) {
    catchPrey(world, animal, prey);
    return true;
  }
  move(world, animal, 'hunt', way.first, way.distance <= RUSH_DISTANCE);
  return true;
}

function catchPrey(world: World, hunter: Animal, prey: Animal): void {
  removeAnimal(world, prey);
  world.events.push({
    kind: 'caught',
    at: prey.at,
    id: prey.id,
    species: prey.species,
    hunter: hunter.species,
  });
  move(world, hunter, 'eat', prey.at, true);
  hunter.until = world.tick + MEAL_TICKS;
  eat(hunter);
  // Large prey also feeds the pack.
  let servings = TRAITS[prey.species].serves - 1;
  for (const other of world.animals) {
    if (
      other === hunter ||
      // It may have died earlier in this tick.
      !world.byId.has(other.id) ||
      other.species !== hunter.species ||
      distanceBetween(world, other.at, hunter.at) > SHARE_REACH
    ) {
      continue;
    }
    if (other.mother === hunter.id && !isAdult(other)) eat(other);
    else if (servings > 0 && other.food < SATISFIED) {
      servings--;
      eat(other);
    }
  }
}

function eat(animal: Animal): void {
  animal.food = Math.min(FULL, animal.food + MEAL);
}

function canBreed(world: World, animal: Animal): boolean {
  return (
    isAdult(animal) &&
    world.tick >= animal.breedsAt &&
    animal.food >= TRAITS[animal.species].hungry &&
    animal.water >= THIRSTY
  );
}

function court(world: World, key: number, animal: Animal): boolean {
  if (!canBreed(world, animal) || world.animals.length >= MAX_ANIMALS) return false;
  const { sight, crowd } = TRAITS[animal.species];
  let neighbors = 0;
  for (const other of world.animals) {
    if (
      other.species === animal.species &&
      world.byId.has(other.id) &&
      distanceBetween(world, animal.at, other.at) <= crowd.reach
    ) {
      neighbors++;
    }
  }
  if (neighbors > crowd.count) return false;
  const partner = closest(world, animal, [animal.species], sight, (other) =>
    canBreed(world, other),
  );
  if (!partner) return false;
  animal.other = partner.id;
  if (distanceBetween(world, animal.at, partner.at) <= 1) {
    giveBirth(world, key, animal, partner);
    return true;
  }
  const way = lookAround(world, key, animal.id, sight + 2).find(({ at }) => at === partner.at);
  if (!way) return false;
  move(world, animal, 'court', way.first);
  return true;
}

function giveBirth(world: World, key: number, mother: Animal, father: Animal): void {
  const { maxLitter, breedingPause } = TRAITS[mother.species];
  const count = Math.min(
    1 + draw(key, mother.id, Draw.litter, maxLitter),
    MAX_ANIMALS - world.animals.length,
  );
  for (let i = 0; i < count; i++) {
    addAnimal(world, mother.species, mother.at, {
      mother: mother.id,
      age: 0,
      facing: mother.facing,
      food: 8000,
      water: 8000,
      until: world.tick + COURT_TICKS + i * 3,
    });
  }
  const breedsAt = world.tick + Math.trunc((breedingPause * 100) / world.settings.breeding);
  for (const parent of [mother, father]) {
    parent.breedsAt = breedsAt;
    parent.other = parent === mother ? father.id : mother.id;
  }
  stay(world, mother, 'court', COURT_TICKS);
  const { id, at, species } = mother;
  world.events.push({ kind: 'born', at, species, mother: id, count });
}

function followMother(world: World, key: number, animal: Animal): boolean {
  if (isAdult(animal)) return false;
  const mother = world.byId.get(animal.mother);
  if (!mother || distanceBetween(world, animal.at, mother.at) <= FOLLOW_DISTANCE) return false;
  const way = lookAround(world, key, animal.id, SEARCH_REACH).find(({ at }) => at === mother.at);
  if (!way) return false;
  animal.other = mother.id;
  move(world, animal, 'follow', way.first, way.distance > FOLLOW_DISTANCE * 2);
  return true;
}

/** Adults of some species do not like to be alone. */
function joinHerd(world: World, key: number, animal: Animal): boolean {
  const { herd, hungry, sight } = TRAITS[animal.species];
  if (!herd || animal.food < hungry) return false;
  const friend = closest(world, animal, [animal.species], sight, isAdult);
  if (!friend || distanceBetween(world, animal.at, friend.at) <= HERD_DISTANCE) return false;
  const way = lookAround(world, key, animal.id, sight + 2).find(({ at }) => at === friend.at);
  if (!way) return false;
  animal.other = friend.id;
  move(world, animal, 'gather', way.first);
  return true;
}

/** Walks to some place close by, then looks around for a while. Hungry animals do not rest. */
function wander(world: World, key: number, animal: Animal): void {
  const hungry = animal.food < TRAITS[animal.species].hungry;
  if (animal.at === animal.destination || animal.activity !== 'wander') {
    if (!hungry && draw(key, animal.id, Draw.pause, 100) < 60) {
      animal.destination = animal.at;
      stay(world, animal, 'idle', 8 + draw(key, animal.id, Draw.pauseLength, 25));
      return;
    }
    const places = lookAround(world, key, animal.id, hungry ? SEARCH_REACH : WANDER_REACH);
    // The later half is far away, so that it gets somewhere.
    const half = Math.trunc(places.length / 2);
    const place = places[half + draw(key, animal.id, Draw.destination, places.length - half)];
    animal.destination = place?.at ?? animal.at;
  }
  const way = lookAround(world, key, animal.id, SEARCH_REACH).find(
    ({ at }) => at === animal.destination,
  );
  // The place can be out of reach by now.
  if (!way) animal.destination = animal.at;
  move(world, animal, 'wander', way?.first ?? animal.at);
}
