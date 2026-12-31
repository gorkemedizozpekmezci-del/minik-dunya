import {
  ACTIVITIES,
  DISASTERS,
  GENE_NAMES,
  MAX_CRACK,
  MAX_PLANTS,
  SEEDLING,
  SPECIES,
  Terrain,
  WEATHERS,
  forSpecies,
  isAdult,
  type Activity,
  type Animal,
  type Disaster,
  type Genes,
  type Species,
  type Weather,
  type World,
} from '../sim/index.ts';

/**
 * What the worker sends after each tick: a single array of whole numbers, which is handed over
 * without a copy and used again later. So a running world leaves nothing for the garbage collector.
 *
 *     tick, number of animals, number of changed cells, weather, strokes that can be undone,
 *     direction and strength of the wind, snow,
 *     the disaster: its kind, place, beginning and end, and place and time of the last lightning,
 *     the animals, the changed cells
 */
const HEADER = 14;
const FIELDS = 13;

export const PLANT_LEVELS = 5;
export function plantLevel(amount: number): number {
  return Math.min(PLANT_LEVELS - 1, Math.trunc((amount * PLANT_LEVELS) / MAX_PLANTS));
}

const LOOKS = 1 << 11;
const BURNING = 1 << 6;
const FLOWERS = 1 << 7;
const FLOODED = 1 << 8;
/** Cracks become less deep in three steps until they are gone. */
const CRACK_START = 9;
export const CRACK_LEVELS = 4;
const crackLevel = (depth: number) =>
  Math.trunc((depth * (CRACK_LEVELS - 1) + MAX_CRACK - 1) / MAX_CRACK);
/** Flowers come up some time after the boars were there. */
const FRESH = 90;
/**
 * How a cell looks: its ground, how much grows there, whether it burns or is below a flood, and its
 * cracks. In a single number. Where there is water, the level is 1 if it is frozen, and where there is
 * a tree if it is fully grown.
 */
export function lookOf(world: World, at: number): number {
  const { terrain, plants, dug, ice, fire, flood, cracks } = world;
  const kind = terrain[at] as number;
  const amount = plants[at] as number;
  let level = plantLevel(amount);
  if (kind === Terrain.water) level = ice[at] as number;
  else if (kind === Terrain.tree) level = amount < SEEDLING ? 0 : 1;
  const holes = dug[at] as number;
  const flowers = holes > 0 && holes < FRESH;
  return (
    kind |
    (level << 3) |
    (fire[at] === 0 ? 0 : BURNING) |
    (flowers ? FLOWERS : 0) |
    (flood[at] === 0 ? 0 : FLOODED) |
    (crackLevel(cracks[at] as number) << CRACK_START)
  );
}
export interface Look {
  kind: number;
  level: number;
  burning: boolean;
  flowers: boolean;
  flooded: boolean;
  /** 0 for none, up to 3. */
  cracks: number;
}
export function readLook(look: number): Look {
  return {
    kind: look & 7,
    level: (look >> 3) & 7,
    burning: (look & BURNING) > 0,
    flowers: (look & FLOWERS) > 0,
    flooded: (look & FLOODED) > 0,
    cracks: look >> CRACK_START,
  };
}

export function frameLength({ capacity, terrain }: World): number {
  return HEADER + capacity * FIELDS + terrain.length;
}

/** Writes the state of a world. `looks` is what was sent before, and is brought up to date. */
export function writeFrame(frame: Int32Array, world: World, looks: Uint16Array): void {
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
    frame[next++] = animal.generation;
    frame[next++] = animal.young;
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
  frame[5] = world.windDirection;
  frame[6] = world.windStrength;
  frame[7] = world.snow;
  const { disaster } = world;
  frame[8] = disaster ? DISASTERS.indexOf(disaster.kind) : -1;
  frame[9] = disaster?.at ?? 0;
  frame[10] = disaster?.since ?? 0;
  frame[11] = disaster?.until ?? 0;
  frame[12] = disaster?.mark ?? 0;
  // Before the first one, there is no lightning.
  frame[13] = disaster?.kind === 'storm' && disaster.count > 0 ? disaster.marked : -1;
}

/** The bits of a number that hold the species, the activity and the rest of an animal. */
const SPECIES_BITS = 8;
const ACTIVITY_BITS = 8;
const FACING = 1 << (SPECIES_BITS + ACTIVITY_BITS);
const ADULT = FACING << 1;
/** Then the genes, one after the other. */
const GENE_BITS = 3;
const GENE_START = SPECIES_BITS + ACTIVITY_BITS + 2;
const mask = (bits: number) => (1 << bits) - 1;
export const MAX_KINDS = {
  species: 1 << SPECIES_BITS,
  activities: 1 << ACTIVITY_BITS,
  genes: 1 << GENE_BITS,
};

function packKind(animal: Animal): number {
  let genes = 0;
  for (const [index, name] of GENE_NAMES.entries()) genes |= animal[name] << (index * GENE_BITS);
  return (
    SPECIES.indexOf(animal.species) |
    (ACTIVITIES.indexOf(animal.activity) << SPECIES_BITS) |
    (animal.facing > 0 ? FACING : 0) |
    (isAdult(animal) ? ADULT : 0) |
    (genes << GENE_START)
  );
}

/** See `World`. */
export interface Wind {
  direction: number;
  strength: number;
}

const value = (frame: Int32Array, index: number) => frame[index] as number;

export const frameTick = (frame: Int32Array) => value(frame, 0);
export const animalCount = (frame: Int32Array) => value(frame, 1);
export const frameWeather = (frame: Int32Array) => WEATHERS[value(frame, 3)] as Weather;
export const canUndo = (frame: Int32Array) => value(frame, 4) > 0;
export const frameWind = (frame: Int32Array): Wind => ({
  direction: value(frame, 5),
  strength: value(frame, 6),
});
export const frameSnow = (frame: Int32Array) => value(frame, 7);

/** What is to be seen of a disaster. `struck` is the time of the last lightning, or -1. */
export type DisasterView = Pick<Disaster, 'kind' | 'at' | 'since' | 'until' | 'mark'> & {
  struck: number;
};
export function frameDisaster(frame: Int32Array): DisasterView | null {
  const kind = DISASTERS[value(frame, 8)];
  if (!kind) return null;
  const [at, since, until, mark, struck] = [9, 10, 11, 12, 13].map((index) => value(frame, index));
  return { kind, at, since, until, mark, struck } as DisasterView;
}

/** Goes through the changed cells. */
export function readChanges(frame: Int32Array, change: (at: number, look: number) => void): void {
  const start = HEADER + animalCount(frame) * FIELDS;
  for (let index = start; index < start + value(frame, 2); index++) {
    const packed = value(frame, index);
    change(Math.trunc(packed / LOOKS), packed % LOOKS);
  }
}

export interface AnimalView extends Genes {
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
  generation: number;
  young: number;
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
    generation: 1,
    young: 0,
    shade: 0,
    pattern: 0,
    build: 0,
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
  into.generation = value(frame, start + 11);
  into.young = value(frame, start + 12);
  for (let index = 0; index < GENE_NAMES.length; index++) {
    const name = GENE_NAMES[index] as keyof Genes;
    into[name] = (kind >> (GENE_START + index * GENE_BITS)) & mask(GENE_BITS);
  }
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
