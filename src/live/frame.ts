import {
  ACTIVITIES,
  MAX_ANIMALS,
  MAX_PLANTS,
  SPECIES,
  WEATHERS,
  forSpecies,
  isAdult,
  type Activity,
  type Animal,
  type Species,
  type Weather,
  type World,
} from '../sim/index.ts';

/**
 * What the worker sends after each tick: a single array of whole numbers, which is handed over
 * without a copy and used again later. So a running world leaves nothing for the garbage collector.
 *
 *     tick, number of animals, number of changed cells, weather, strokes that can be undone,
 *     the animals, the changed cells
 */
const HEADER = 5;
const FIELDS = 11;

export const PLANT_LEVELS = 5;
export function plantLevel(amount: number): number {
  return Math.min(PLANT_LEVELS - 1, Math.trunc((amount * PLANT_LEVELS) / MAX_PLANTS));
}

const LOOKS = 128;
const BURNING = 1 << 6;
/** How a cell looks: its ground, how much grows there, and whether it burns. In a single number. */
export function lookOf({ terrain, plants, fire }: World, at: number): number {
  const level = plantLevel(plants[at] as number);
  return (terrain[at] as number) | (level << 3) | (fire[at] === 0 ? 0 : BURNING);
}
export interface Look {
  kind: number;
  level: number;
  burning: boolean;
}
export function readLook(look: number): Look {
  return { kind: look & 7, level: (look >> 3) & 7, burning: look >= BURNING };
}

export function frameLength(cells: number): number {
  return HEADER + MAX_ANIMALS * FIELDS + cells;
}

/** Writes the state of a world. `looks` is what was sent before, and is brought up to date. */
export function writeFrame(frame: Int32Array, world: World, looks: Uint8Array): void {
  let next = HEADER;
  for (const animal of world.animals) {
    frame[next++] = animal.id;
    frame[next++] = packKind(animal);
    frame[next++] = animal.from;
    frame[next++] = animal.at;
    frame[next++] = animal.since;
    frame[next++] = animal.until;
    frame[next++] = animal.food;
    frame[next++] = animal.water;
    frame[next++] = animal.rest;
    frame[next++] = animal.age;
    frame[next++] = animal.other;
  }
  let changes = 0;
  for (let at = 0; at < looks.length; at++) {
    const look = lookOf(world, at);
    if (look === looks[at]) continue;
    looks[at] = look;
    frame[next++] = at * LOOKS + look;
    changes++;
  }
  frame[0] = world.tick;
  frame[1] = world.animals.length;
  frame[2] = changes;
  frame[3] = WEATHERS.indexOf(world.weather);
  frame[4] = world.strokes.length;
}

/** The bits of a number that hold the species, the activity and the rest of an animal. */
const SPECIES_BITS = 8;
const ACTIVITY_BITS = 8;
const FACING = 1 << (SPECIES_BITS + ACTIVITY_BITS);
const ADULT = FACING << 1;
const mask = (bits: number) => (1 << bits) - 1;
export const MAX_KINDS = { species: 1 << SPECIES_BITS, activities: 1 << ACTIVITY_BITS };

function packKind(animal: Animal): number {
  return (
    SPECIES.indexOf(animal.species) |
    (ACTIVITIES.indexOf(animal.activity) << SPECIES_BITS) |
    (animal.facing > 0 ? FACING : 0) |
    (isAdult(animal) ? ADULT : 0)
  );
}

const value = (frame: Int32Array, index: number) => frame[index] as number;

export const frameTick = (frame: Int32Array) => value(frame, 0);
export const animalCount = (frame: Int32Array) => value(frame, 1);
export const frameWeather = (frame: Int32Array) => WEATHERS[value(frame, 3)] as Weather;
export const canUndo = (frame: Int32Array) => value(frame, 4) > 0;

/** Goes through the changed cells. */
export function readChanges(frame: Int32Array, change: (at: number, look: number) => void): void {
  const start = HEADER + animalCount(frame) * FIELDS;
  for (let index = start; index < start + value(frame, 2); index++) {
    const packed = value(frame, index);
    change(Math.trunc(packed / LOOKS), packed % LOOKS);
  }
}

export interface AnimalView {
  id: number;
  species: Species;
  activity: Activity;
  facing: 1 | -1;
  adult: boolean;
  from: number;
  at: number;
  since: number;
  until: number;
  food: number;
  water: number;
  rest: number;
  age: number;
  other: number;
}

export function emptyView(): AnimalView {
  return {
    id: 0,
    species: 'rabbit',
    activity: 'idle',
    facing: 1,
    adult: true,
    from: 0,
    at: 0,
    since: 0,
    until: 0,
    food: 0,
    water: 0,
    rest: 0,
    age: 0,
    other: 0,
  };
}

/** Reads an animal into an object that is there already, because this happens for all of them. */
export function readAnimal(frame: Int32Array, index: number, into: AnimalView): AnimalView {
  const start = HEADER + index * FIELDS;
  const kind = value(frame, start + 1);
  into.id = value(frame, start);
  into.species = SPECIES[kind & mask(SPECIES_BITS)] as Species;
  into.activity = ACTIVITIES[(kind >> SPECIES_BITS) & mask(ACTIVITY_BITS)] as Activity;
  into.facing = (kind & FACING) === 0 ? -1 : 1;
  into.adult = (kind & ADULT) !== 0;
  into.from = value(frame, start + 2);
  into.at = value(frame, start + 3);
  into.since = value(frame, start + 4);
  into.until = value(frame, start + 5);
  into.food = value(frame, start + 6);
  into.water = value(frame, start + 7);
  into.rest = value(frame, start + 8);
  into.age = value(frame, start + 9);
  into.other = value(frame, start + 10);
  return into;
}

/** Which animal of a frame has an id, or -1. The animals are in the order of their ids. */
export function findAnimal(frame: Int32Array, id: number): number {
  let low = 0;
  let high = animalCount(frame) - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const found = value(frame, HEADER + middle * FIELDS);
    if (found === id) return middle;
    if (found < id) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

export function countSpecies(frame: Int32Array): Record<Species, number> {
  const counts = forSpecies(() => 0);
  for (let index = 0; index < animalCount(frame); index++) {
    counts[SPECIES[value(frame, HEADER + index * FIELDS + 1) & mask(SPECIES_BITS)] as Species]++;
  }
  return counts;
}
