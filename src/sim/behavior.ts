import { cell } from './cells.ts';
import { isNight, seasonAt } from './calendar.ts';
import { isSnowy } from './climate.ts';
import { canBe, isNearLand, isSafe, likes } from './habitat.ts';
import { inherit } from './heredity.ts';
import { wayAshore } from './ice.ts';
import { FULL, MAX_DUG, SEEDLING, THIRSTY } from './limits.ts';
import { best, move, stay } from './moves.ts';
import { distanceBetween, findWay, lookAround, type Place } from './paths.ts';
import { visitNear } from './presence.ts';
import { Draw, draw } from './random.ts';
import { escape, isCarried, takeShelter } from './refuge.ts';
import { HUNTERS, TRAITS, isHunter, onlyHunts, preyOf, type Species } from './species.ts';
import { NO_WATER, Terrain, visitAround } from './terrain.ts';
import { plantTree, sow } from './woods.ts';
import { addAnimal, removeAnimal, type Activity, type Animal, type World } from './world.ts';

/** With less than this left when they get to the water, they have to leave now. */
const WATER_RESERVE = 1500;
/** Animals sleep when they have less than this. */
const TIRED = 2500;
/** At their time of the day they already sleep when they have less than this. */
const DROWSY = 6500;
/** They go on until they have this much. */
const SATISFIED = 9500;

/** What an animal leaves of a plant, so that it can grow again. */
const PLANTS_LEFT = SEEDLING;
const BITE = 5;
/** Food from one unit. */
const GRASS_FOOD = 25;
const BERRY_FOOD = 50;
const NUT_FOOD = 90;
const WATER_FOOD = 40;
const INSECT_FOOD = 45;
const MOUSE_FOOD = 40;
/** Mice live where the grass is at least this high. With more food than this, nobody looks for them. */
const MOUSE_GRASS = 40;
const FULL_OF_MICE = 4500;
const BITE_TICKS = 4;
/** To find the grass below the snow. */
const DIG_TICKS = 2;
/** So long an animal stays in its refuge when there is a hunter around. */
const HIDE_TICKS = 6;
/** How often a climber hides a nut instead of looking around, in percent, and how long it takes. */
const BURY_CHANCE = { spring: 4, summer: 4, autumn: 25, winter: 0 } as const;
const BURY_TICKS = 12;
const SIP_TICKS = 4;
const SIP = 1200;
const NAP_TICKS = 8;
const NAP = 400;

/** Prey runs from a hunt from afar, and from any other hunter only when it is close. */
const TOO_CLOSE = 2;
const FLIGHT_REACH = 4;
/** How much better a refuge is than any other place. */
const REFUGE_WORTH = 60;

const HUNT_TICKS = 70;
const HUNT_PAUSE = 120;
/** From this far away a hunter runs. */
const RUSH_DISTANCE = 5;
/** In percent, for each time that a hunter gets next to its prey. */
const CATCH_CHANCE = 30;
/**
 * Where a hunter sees fewer than this, or where there is room for so many times as many in the world,
 * it looks for other prey first. Who also eats something else then only hunts when it starves. That
 * way, a species that has become rare can recover.
 */
const PLENTY_OF_PREY = 3;
const RARE = 4;
const STARVING = 2500;
/** Bears reach so many cells into the water. */
const FISHING_REACH = 2;
const MEAL = 6000;
const MEAL_TICKS = 25;
/** Others eat with a hunter when they are this close. */
const SHARE_REACH = 10;

const COURT_TICKS = 20;
/** Birds hear each other from afar. */
const CALL_REACH = 40;
const FOLLOW_DISTANCE = 2;
const HERD_DISTANCE = 4;
const WANDER_REACH = 5;
/** How often birds fly to a tree, in percent. */
const PERCH_CHANCE = 60;
const SEARCH_REACH = 7;

export function isAdult(animal: Animal): boolean {
  return animal.age >= TRAITS[animal.species].adultAge;
}

/** What `animal` does next, now that it has finished what it was doing. */
export function decide(world: World, key: number, animal: Animal): void {
  if (isCarried(world, key, animal) || escape(world, key, animal)) return;
  if (world.thawing && goAshore(world, animal)) return;
  if (HUNTERS[animal.species].length > 0 && flee(world, key, animal)) return;
  if (goOn(world, animal)) return;
  if (satisfyNeed(world, key, animal)) return;
  if (takeShelter(world, key, animal)) return;
  if (court(world, key, animal)) return;
  if (followMother(world, key, animal)) return;
  if (joinHerd(world, key, animal)) return;
  wander(world, key, animal);
}

/** The closest animal of some species that matches. Of equal ones, the one with the lowest id. */
function closest(
  world: World,
  animal: Animal,
  species: readonly Species[],
  reach: number,
  matches: (other: Animal, distance: number) => boolean,
): Animal | undefined {
  let found: Animal | undefined;
  let nearest = reach + 1;
  for (const kind of species) {
    visitNear(world, kind, animal.at, reach, (other, distance) => {
      if (other === animal || distance > nearest) return;
      if (distance === nearest && other.id > (found?.id ?? 0)) return;
      if (!matches(other, distance)) return;
      nearest = distance;
      found = other;
    });
  }
  return found;
}

/** Leaves the ice as soon as it melts, before anything else. */
function goAshore(world: World, animal: Animal): boolean {
  if (cell(world.ice, animal.at) === 0 || TRAITS[animal.species].lives !== 'land') return false;
  const next = wayAshore(world, animal.at)?.[1];
  if (next === undefined) return false;
  animal.other = 0;
  move(world, animal, 'ashore', next, true);
  return true;
}

function flee(world: World, key: number, animal: Animal): boolean {
  const { sight, strong, climbs } = TRAITS[animal.species];
  const { at: here, species } = animal;
  if (strong && isAdult(animal)) return false;
  const hunter = closest(
    world,
    animal,
    HUNTERS[animal.species],
    sight,
    (other, distance) =>
      (other.activity === 'hunt' || distance <= TOO_CLOSE) &&
      // While a blizzard lasts, hunters and prey wait for its end side by side.
      other.activity !== 'shelter' &&
      isPrey(animal, other.species),
  );
  if (!hunter) return false;
  if (isSafe(world, animal, here, hunter.species)) {
    animal.other = hunter.id;
    stay(world, animal, climbs ? 'climb' : 'hide', HIDE_TICKS);
    return true;
  }
  const hides = climbs || TRAITS[species].lives !== 'land';
  const refuge = best(
    lookAround(world, key, animal.id, hides ? sight : FLIGHT_REACH),
    ({ at, distance }) =>
      distanceBetween(world, at, hunter.at) * 4 -
      distance +
      (isSafe(world, animal, at, hunter.species) ? REFUGE_WORTH - distance * 4 : 0),
  );
  animal.other = hunter.id;
  move(world, animal, 'flee', refuge?.first ?? animal.at, true);
  return true;
}

/** Whether a hunter would catch an animal of this age. */
function isPrey(animal: Animal, hunter: Species): boolean {
  if (!isAdult(animal)) return true;
  return !TRAITS[animal.species].strong && !TRAITS[hunter].youngPrey.includes(animal.species);
}

const EATING: ReadonlySet<Activity> = new Set([
  'graze',
  'dig',
  'pick',
  'nibble',
  'peck',
  'dabble',
  'snap',
  'mouse',
]);

/** Finishes a meal, a drink or a sleep before it does something else. */
function goOn(world: World, animal: Animal): boolean {
  if (animal.activity === 'drink' && animal.water < SATISFIED) return drink(world, animal);
  const eating = EATING.has(animal.activity);
  if (eating && animal.food < SATISFIED) return feed(world, animal);
  if (animal.activity === 'rest' && (animal.rest < SATISFIED || staysAsleep(world, animal))) {
    animal.rest = Math.min(FULL, animal.rest + NAP);
    stay(world, animal, 'rest', NAP_TICKS);
    return true;
  }
  return hibernate(world, animal);
}

const isBedtime = ({ tick }: World, { species }: Animal) =>
  isNight(tick) === (TRAITS[species].sleeps === 'night');

/** Sleeps from the beginning of the winter until spring, as long as it has enough. */
function hibernate(world: World, animal: Animal): boolean {
  const { hibernates, hungry } = TRAITS[animal.species];
  if (!hibernates || seasonAt(world.tick) !== 'winter') return false;
  const asleep = animal.activity === 'hibernate';
  if (animal.food < (asleep ? STARVING : hungry)) return false;
  if (animal.water < (asleep ? WATER_RESERVE : THIRSTY)) return false;
  animal.rest = Math.min(FULL, animal.rest + NAP);
  stay(world, animal, 'hibernate', NAP_TICKS);
  return true;
}

/** Those who sleep at night do so until the morning, if they do not have to get up. */
function staysAsleep(world: World, animal: Animal): boolean {
  const { sleeps, hungry } = TRAITS[animal.species];
  if (sleeps !== 'night' || !isBedtime(world, animal)) return false;
  return animal.food >= hungry && animal.water >= THIRSTY;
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

interface Offer {
  /** Where it grows. */
  at: number;
  /** How much there is to eat, and the food from each unit of it. */
  amount: number;
  food: number;
}

/**
 * The best that there is to eat where an animal would be. Nuts are on the trees around it, and
 * insects over the water.
 */
function offerAt(world: World, { species, food: left }: Animal, at: number): Offer {
  const { terrain, plants, ice } = world;
  const { grass, berries, nuts, insects, mice, waterPlants, lives } = TRAITS[species];
  const kind = cell(terrain, at);
  const offer = { at, amount: cell(plants, at) - PLANTS_LEFT, food: 0 };
  // Birds find nothing below a flood.
  if (lives === 'air' && cell(world.flood, at) > 0) return offer;
  if (kind === Terrain.meadow && grass) offer.food = GRASS_FOOD;
  if (kind === Terrain.bush && berries) offer.food = BERRY_FOOD;
  // Only fish get to what grows below the ice.
  const open = lives === 'water' || cell(ice, at) === 0;
  if (kind === Terrain.water && waterPlants && open) offer.food = WATER_FOOD;
  if (kind === Terrain.meadow && mice && left < FULL_OF_MICE) {
    offer.amount -= MOUSE_GRASS - PLANTS_LEFT;
    offer.food = MOUSE_FOOD;
  }
  if (!nuts && !insects) return offer;
  const [source, food] = nuts ? [Terrain.tree, NUT_FOOD] : [Terrain.water, INSECT_FOOD];
  visitAround(world, at, (to) => {
    if (cell(terrain, to) !== source || cell(ice, to) > 0) return;
    const amount = cell(plants, to) - PLANTS_LEFT;
    if (amount * food > offer.amount * offer.food) Object.assign(offer, { at: to, amount, food });
  });
  return offer;
}

/** Eats some of what grows where it is. */
function feed(world: World, animal: Animal): boolean {
  const { at, amount, food } = offerAt(world, animal, animal.at);
  const eaten = Math.min(BITE, amount);
  if (eaten <= 0 || food === 0) return false;
  const { digs, mice, lives, insects } = TRAITS[animal.species];
  // Neither seeds nor mice make the grass shorter.
  const picks = lives === 'air' && world.terrain[at] === Terrain.meadow;
  if (!picks) world.plants[at] = cell(world.plants, at) - eaten;
  animal.food = Math.min(FULL, animal.food + eaten * food);
  const kind = cell(world.terrain, at);
  if (kind === Terrain.bush) stay(world, animal, 'pick', BITE_TICKS);
  else if (kind === Terrain.tree) stay(world, animal, 'nibble', BITE_TICKS);
  else if (kind === Terrain.water) stay(world, animal, insects ? 'snap' : 'dabble', BITE_TICKS);
  else {
    if (digs) world.dug[at] = MAX_DUG;
    const ticks = BITE_TICKS + (isSnowy(world, at) ? DIG_TICKS : 0);
    const way = lives === 'air' ? 'peck' : 'graze';
    stay(world, animal, mice ? 'mouse' : digs ? 'dig' : way, ticks);
  }
  return true;
}

/** Whether an animal would come too late to the water if it looked for food first. */
function mustDrink(world: World, animal: Animal): boolean {
  const { walk, thirst } = TRAITS[animal.species];
  const way = cell(world.waterDistance, animal.at);
  // Ways around others are longer.
  return animal.water < WATER_RESERVE + way * (walk + 2) * thirst;
}

/** Takes care of what the animal lacks most, if it lacks anything. */
function satisfyNeed(world: World, key: number, animal: Animal): boolean {
  const { hungry } = TRAITS[animal.species];
  const tired = isBedtime(world, animal) ? DROWSY : TIRED;
  if (mustDrink(world, animal) && findWater(world, key, animal)) return true;
  const needs = [
    { missing: THIRSTY - animal.water, act: () => findWater(world, key, animal) },
    { missing: hungry - animal.food, act: () => findFood(world, key, animal) },
    { missing: tired - animal.rest, act: () => fallAsleep(world, key, animal) },
  ];
  return needs
    .filter(({ missing }) => missing > 0)
    .sort((a, b) => b.missing - a.missing)
    .some(({ act }) => act());
}

/** Birds sleep on a tree, if there is one. */
function fallAsleep(world: World, key: number, animal: Animal): boolean {
  if (TRAITS[animal.species].lives === 'air' && !likes(world, animal.species, animal.at)) {
    const tree = best(lookAround(world, key, animal.id, SEARCH_REACH), ({ at, distance }) =>
      likes(world, animal.species, at) ? 100 - distance * 8 - cell(world.crowd, at) * 10 : 0,
    );
    if (tree) {
      move(world, animal, 'wander', tree.first);
      return true;
    }
  }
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
  // All but wolves also find something else.
  return hunt(world, key, animal) || forage(world, key, animal);
}

function forage(world: World, key: number, animal: Animal): boolean {
  const place = best(lookAround(world, key, animal.id, SEARCH_REACH), ({ at, distance }) => {
    const { amount, food } = offerAt(world, animal, at);
    const worth = Math.trunc(((amount - BITE) * 4 * food) / (distance + 2));
    return worth - (distance > 0 ? cell(world.crowd, at) * 200 : 0);
  });
  if (!place) return false;
  if (place.distance === 0) return feed(world, animal);
  move(world, animal, 'forage', place.first);
  return true;
}

function hunt(world: World, key: number, animal: Animal): boolean {
  if (!isAdult(animal) || world.tick < animal.huntsAt) return false;
  const { sight, huntsBelow, lives } = TRAITS[animal.species];
  // Bears always like to fish.
  const wanted = preyOf(animal.species).filter(
    (species) => animal.food < huntsBelow || TRAITS[species].lives === 'water',
  );
  if (wanted.length === 0) return false;
  // Hawks only see well by day, and owls hunt at night.
  if (lives === 'air' && isBedtime(world, animal)) return false;
  if (animal.activity !== 'hunt') animal.huntEnds = world.tick + HUNT_TICKS;
  if (world.tick >= animal.huntEnds) {
    // Out of breath. The prey got away.
    animal.huntsAt = world.tick + HUNT_PAUSE;
    return false;
  }
  const within = (other: Animal) =>
    isPrey(other, animal.species) &&
    !isSafe(world, other, other.at, animal.species) &&
    (canBe(world, animal.species, other.at) || isNearLand(world, other.at));
  // What there is plenty of comes first. Who can eat something else spares the rest for a long time.
  let [prey, rare]: (Animal | undefined)[] = [];
  for (const species of wanted) {
    const found = closest(world, animal, [species], sight, within);
    if (found && isRare(world, animal, species)) rare ??= found;
    else prey ??= found;
  }
  if (!prey && (onlyHunts(animal.species) || animal.food < STARVING)) prey = rare;
  if (!prey) return false;
  const way = wayTo(world, key, animal, prey.at);
  if (!way) return false;
  animal.other = prey.id;
  if (way.distance <= 1 && draw(key, animal.id, Draw.catch, 100) < CATCH_CHANCE) {
    catchPrey(world, animal, prey);
    return true;
  }
  move(world, animal, 'hunt', way.first, way.distance <= RUSH_DISTANCE);
  return true;
}

/** The way of a hunter to its prey. Bears catch fish from the shore. */
function wayTo(world: World, key: number, hunter: Animal, goal: number): Place | undefined {
  const reach = TRAITS[hunter.species].sight + 3;
  if (canBe(world, hunter.species, goal)) return findWay(world, key, hunter.id, reach, goal);
  const shore = lookAround(world, key, hunter.id, reach).find(
    ({ at }) => distanceBetween(world, at, goal) <= FISHING_REACH,
  );
  return shore && { ...shore, distance: shore.distance + 1 };
}

function isRare(world: World, { species, at }: Animal, prey: Species): boolean {
  const { sight } = TRAITS[species];
  const { capacity, counts } = world;
  if (counts[prey] * RARE * 100 < capacity * TRAITS[prey].share) return true;
  let seen = 0;
  visitNear(world, prey, at, sight, () => {
    seen++;
  });
  // A flock is plenty already.
  return seen < (TRAITS[prey].flock ? 1 : PLENTY_OF_PREY);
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
  const meal = canBe(world, hunter.species, prey.at) ? prey.at : hunter.at;
  move(world, hunter, 'eat', meal, true);
  hunter.until = world.tick + MEAL_TICKS;
  eat(hunter);
  // Large prey also feeds the pack.
  let servings = TRAITS[prey.species].serves - 1;
  const pack: Animal[] = [];
  visitNear(world, hunter.species, hunter.at, SHARE_REACH, (other) => {
    if (other !== hunter) pack.push(other);
  });
  // The oldest ones first.
  for (const other of pack.sort((a, b) => a.id - b.id)) {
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

/** For how many more young of a species there is room. */
function roomFor({ capacity, animals, counts }: World, species: Species): number {
  const own = Math.trunc((capacity * TRAITS[species].share) / 100) - counts[species];
  return Math.max(0, Math.min(own, capacity - animals.length));
}

function court(world: World, key: number, animal: Animal): boolean {
  if (!canBreed(world, animal) || roomFor(world, animal.species) === 0) return false;
  const { sight, crowd, lives, flock } = TRAITS[animal.species];
  const calls = isHunter(animal.species) ? world.call : 0;
  const reach = lives === 'air' ? CALL_REACH + calls : Math.max(sight, calls);
  let neighbors = 0;
  visitNear(world, animal.species, animal.at, crowd.reach, () => {
    neighbors++;
  });
  if (neighbors > crowd.count) return false;
  const partner = flock
    ? animal
    : closest(world, animal, [animal.species], reach, (other) => canBreed(world, other));
  if (!partner) return false;
  animal.other = partner.id;
  if (distanceBetween(world, animal.at, partner.at) <= 1) {
    giveBirth(world, key, animal, partner);
    return true;
  }
  const way = findWay(world, key, animal.id, reach + 2, partner.at);
  if (!way) return false;
  move(world, animal, 'court', way.first);
  return true;
}

function giveBirth(world: World, key: number, mother: Animal, father: Animal): void {
  const { maxLitter, breedingPause } = TRAITS[mother.species];
  const count = Math.min(
    1 + draw(key, mother.id, Draw.litter, maxLitter),
    roomFor(world, mother.species),
  );
  const generation = Math.max(mother.generation, father.generation) + 1;
  for (let i = 0; i < count; i++) {
    addAnimal(world, mother.species, mother.at, {
      mother: mother.id,
      generation,
      ...inherit(key, world.nextId, mother, father),
      age: 0,
      facing: mother.facing,
      food: 8000,
      water: 8000,
      until: world.tick + COURT_TICKS + i * 3,
    });
  }
  const breedsAt = world.tick + Math.trunc((breedingPause * 100) / world.settings.breeding);
  for (const parent of new Set([mother, father])) {
    parent.breedsAt = breedsAt;
    parent.young += count;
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
  const way = findWay(world, key, animal.id, SEARCH_REACH, mother.at);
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
  const way = findWay(world, key, animal.id, sight + 2, friend.at);
  if (!way) return false;
  animal.other = friend.id;
  move(world, animal, 'gather', way.first);
  return true;
}

/** Hides a nut. Some of them are forgotten, and become trees. */
function bury(world: World, key: number, animal: Animal): boolean {
  if (cell(world.terrain, animal.at) !== Terrain.meadow) return false;
  const chance = BURY_CHANCE[seasonAt(world.tick)];
  if (draw(key, animal.id, Draw.bury, 100) >= chance) return false;
  animal.destination = animal.at;
  stay(world, animal, 'bury', BURY_TICKS);
  plantTree(world, key, animal);
  return true;
}

/** Moves to some place close by, then looks around for a while. Hungry animals do not rest. */
function wander(world: World, key: number, animal: Animal): void {
  const { climbs, sows, lives, hungry: limit } = TRAITS[animal.species];
  const hungry = animal.food < limit;
  if (animal.at === animal.destination || animal.activity !== 'wander') {
    if (!hungry && climbs && bury(world, key, animal)) return;
    if (!hungry && draw(key, animal.id, Draw.pause, 100) < 60) {
      animal.destination = animal.at;
      if (sows) sow(world, key, animal);
      stay(world, animal, 'idle', 8 + draw(key, animal.id, Draw.pauseLength, 25));
      return;
    }
    let places = lookAround(world, key, animal.id, hungry ? SEARCH_REACH : WANDER_REACH);
    // Climbers stay with the trees, if there are any. Birds often are somewhere else.
    if (lives !== 'air' || draw(key, animal.id, Draw.perch, 100) < PERCH_CHANCE) {
      const liked = places.filter(({ at }) => likes(world, animal.species, at));
      if (liked.length > 0) places = liked;
    }
    // The later half is far away, so that it gets somewhere.
    const half = Math.trunc(places.length / 2);
    const place = places[half + draw(key, animal.id, Draw.destination, places.length - half)];
    animal.destination = place?.at ?? animal.at;
  }
  const way = findWay(world, key, animal.id, SEARCH_REACH, animal.destination);
  // The place can be out of reach by now.
  if (!way) animal.destination = animal.at;
  move(world, animal, 'wander', way?.first ?? animal.at);
}
