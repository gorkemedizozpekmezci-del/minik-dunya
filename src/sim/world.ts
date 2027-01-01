import type { Intervention, Stroke } from './actions.ts';
import { cell } from './cells.ts';
import type { Season } from './calendar.ts';
import { firstWind, isThawing, usualMoisture } from './climate.ts';
import { NO_FIRE, watchFire } from './fire.ts';
import { watchHeights } from './flood.ts';
import { firstGenes, type Genes } from './heredity.ts';
import { likes } from './habitat.ts';
import { watchWater } from './ice.ts';
import { FULL, WORLD_SIZES, type WorldSize } from './limits.ts';
import { enter, leave, makeBlocks } from './presence.ts';
import { Draw, draw, tickKey } from './random.ts';
import type { Settings } from './settings.ts';
import { SPECIES, TRAITS, forSpecies, type Species } from './species.ts';
import { NO_WATER, Terrain, canGrow, isDry, isWalkable } from './terrain.ts';

/** What an animal is doing. */
export const ACTIVITIES = [
  'idle',
  'wander',
  'forage',
  'graze',
  'pick',
  'toWater',
  'drink',
  'rest',
  'flee',
  'hunt',
  'eat',
  'court',
  'follow',
  'gather',
  'escape',
  'ashore',
  'dig',
  'nibble',
  'bury',
  'climb',
  'hibernate',
  'peck',
  'dabble',
  'snap',
  'mouse',
  'hide',
  'seek',
  'shelter',
  'blown',
] as const;
export type Activity = (typeof ACTIVITIES)[number];

export interface Animal extends Readonly<Genes> {
  /** Never used again, so that an animal can be followed. */
  readonly id: number;
  readonly species: Species;
  /** 0 if the mother is not known. */
  readonly mother: number;
  /** 1 for those who came from elsewhere, and one more than the older one of the parents. */
  readonly generation: number;
  /** How many young it has had. */
  young: number;
  age: number;
  /** The step or the pause that it is in: from one cell to another, between two ticks. */
  from: number;
  at: number;
  since: number;
  until: number;
  activity: Activity;
  /** 1 to the right, -1 to the left. */
  facing: 1 | -1;
  food: number;
  water: number;
  rest: number;
  /** The animal that this one hunts, runs from, courts or follows, or 0. */
  other: number;
  /** The cell where it wanders to. */
  destination: number;
  /** It has no young before this tick. */
  breedsAt: number;
  /** It gives up its hunt at this tick, and starts no other one before `huntsAt`. */
  huntEnds: number;
  huntsAt: number;
}

export const CAUSES = ['age', 'hunger', 'thirst', 'fire'] as const;
export type Cause = (typeof CAUSES)[number];

export const WEATHERS = ['clear', 'rain', 'drought', 'snow'] as const;
export type Weather = (typeof WEATHERS)[number];

/** What happens now and then, one at a time. Fires and droughts are something else. */
export const DISASTERS = ['storm', 'blizzard', 'flood', 'tornado', 'quake'] as const;
export type DisasterKind = (typeof DISASTERS)[number];

export interface Disaster {
  readonly kind: DisasterKind;
  /** Where a tornado is now, or where a quake began. For the others, it means nothing. */
  at: number;
  readonly since: number;
  until: number;
  /** Where lightning was seen last, and when. */
  mark: number;
  marked: number;
  /** How many trees a tornado has passed. */
  passed: number;
  /** How many bolts there were, or how many cells, trees or rocks it has changed. */
  count: number;
}

export type WorldEvent =
  | { kind: 'born'; at: number; species: Species; mother: number; count: number }
  | { kind: 'died'; at: number; id: number; species: Species; cause: Cause }
  | { kind: 'caught'; at: number; id: number; species: Species; hunter: Species }
  /** The last one of a species has died. */
  | { kind: 'gone'; at: number; species: Species }
  | { kind: 'arrived'; at: number; species: Species; count: number }
  /** A user took it away. */
  | { kind: 'removed'; id: number }
  | { kind: 'weather'; weather: Weather; before: Weather }
  /** A season begins. */
  | { kind: 'season'; season: Season }
  | { kind: 'fire'; at: number }
  /** How many cells have burnt since it started. */
  | { kind: 'fireEnded'; at: number; count: number }
  /** Without a place if it is everywhere. */
  | { kind: 'disaster'; disaster: DisasterKind; at: number | null }
  | { kind: 'disasterEnded'; disaster: DisasterKind; at: number | null; count: number }
  | { kind: 'lightning'; at: number };

/** All that decides what a world will be like. The same setup always gives the same world. */
export interface WorldSetup {
  seed: number;
  size: WorldSize;
  settings: Settings;
  terrain: Uint8Array;
  /** How many adults of each species there are at the start. */
  animals: Record<Species, number>;
}

export interface World {
  readonly size: WorldSize;
  readonly width: number;
  readonly height: number;
  /** No more animals than this. */
  readonly capacity: number;
  /** How far hunters hear each other, see `WORLD_SIZES`. */
  readonly call: number;
  readonly seed: number;
  settings: Settings;
  tick: number;
  readonly terrain: Uint8Array;
  /**
   * Grass on meadows, berries on bushes, nuts on trees, plants in the water. A tree without any is
   * still small.
   */
  readonly plants: Uint8Array;
  /** Where boars have dug up a meadow. It gets less until the meadow is as before. */
  readonly dug: Uint8Array;
  /** In the order of their ids. */
  animals: Animal[];
  nextId: number;
  /** Since when there have been too few of a species to have young, or -1. */
  readonly missingSince: Record<Species, number>;
  weather: Weather;
  /** The tick when the weather is clear again, or 0. */
  weatherEnds: number;
  /** Where the wind blows to, from 0 to 7, clockwise from the east. */
  windDirection: number;
  /** From 0 for calm to 3 for a storm. */
  windStrength: number;
  /** How wet the land is, and how much snow lies on it, from 0 to 1000. */
  moisture: number;
  snow: number;
  /** 1 where water is frozen. */
  readonly ice: Uint8Array;
  /** For how many more beats a cell burns, see `fire.ts`. */
  readonly fire: Uint8Array;
  /** How many cells further a fire can spread from here. */
  readonly embers: Uint8Array;
  /** Where the fire began, and how many cells have caught it. One at a time. */
  blaze: { at: number; burnt: number } | null;
  disaster: Disaster | null;
  /** No disaster comes by itself before this tick. */
  quietUntil: number;
  /** 1 where a flood is over the land. The ground below stays as it is. */
  readonly flood: Uint8Array;
  /** How deep the cracks of a quake still are. */
  readonly cracks: Uint8Array;

  /** What can be undone. */
  readonly strokes: Stroke[];
  /** All that the user did, or `null` if that was too much to remember. */
  interventions: Intervention[] | null;

  /** What follows from the rest. */
  /** Whether it is so warm that ice and snow melt. */
  thawing: boolean;
  readonly byId: Map<number, Animal>;
  /** How many animals of each species there are. */
  readonly counts: Record<Species, number>;
  readonly waterDistance: Uint16Array;
  /** How high the land is, only kept during a flood, see `flood.ts`. */
  readonly heights: Uint16Array;
  /** Steps to the closest fire, or `NO_FIRE`. */
  readonly fireDistance: Uint8Array;
  /** How many animals are on a cell. All of them may be on the same one. */
  readonly crowd: Uint16Array;
  /** All animals by where they are, see `presence.ts`. */
  readonly blocks: Animal[][];
  /** What happened in the last tick. */
  events: WorldEvent[];
}

/**
 * All that a world needs to go on. What follows from it is left out, and so are the strokes that
 * could be undone and the log of what the user did.
 */
export interface Snapshot extends Pick<
  World,
  | 'seed'
  | 'settings'
  | 'tick'
  | 'terrain'
  | 'plants'
  | 'dug'
  | 'nextId'
  | 'weather'
  | 'weatherEnds'
  | 'windDirection'
  | 'windStrength'
  | 'moisture'
  | 'snow'
  | 'ice'
  | 'fire'
  | 'embers'
  | 'quietUntil'
  | 'flood'
  | 'cracks'
> {
  size: WorldSize;
  animals: readonly Readonly<Animal>[];
  missingSince: Readonly<Record<Species, number>>;
  blaze: Readonly<{ at: number; burnt: number }> | null;
  disaster: Readonly<Disaster> | null;
}

export function takeSnapshot(world: World): Snapshot {
  const { seed, settings, tick, nextId, weather, weatherEnds, blaze, disaster } = world;
  return {
    seed,
    size: world.size,
    settings,
    tick,
    terrain: world.terrain.slice(),
    plants: world.plants.slice(),
    dug: world.dug.slice(),
    animals: world.animals.map((animal) => ({ ...animal })),
    nextId,
    missingSince: { ...world.missingSince },
    weather,
    weatherEnds,
    windDirection: world.windDirection,
    windStrength: world.windStrength,
    moisture: world.moisture,
    snow: world.snow,
    ice: world.ice.slice(),
    fire: world.fire.slice(),
    embers: world.embers.slice(),
    blaze: blaze && { ...blaze },
    disaster: disaster && { ...disaster },
    quietUntil: world.quietUntil,
    flood: world.flood.slice(),
    cracks: world.cracks.slice(),
  };
}

/** Goes on from a snapshot, exactly as the world would have gone on itself. */
export function restoreWorld(snapshot: Snapshot): World {
  const { size, blaze, disaster, ...rest } = snapshot;
  const { width, height, capacity, call } = WORLD_SIZES[size];
  const animals = snapshot.animals.map((animal) => ({ ...animal }));
  const terrain = snapshot.terrain.slice();
  const world: World = {
    ...rest,
    size,
    width,
    height,
    capacity,
    call,
    terrain,
    plants: snapshot.plants.slice(),
    dug: snapshot.dug.slice(),
    animals,
    missingSince: { ...snapshot.missingSince },
    ice: snapshot.ice.slice(),
    fire: snapshot.fire.slice(),
    embers: snapshot.embers.slice(),
    blaze: blaze && { ...blaze },
    disaster: disaster && { ...disaster },
    flood: snapshot.flood.slice(),
    cracks: snapshot.cracks.slice(),
    strokes: [],
    interventions: [],
    thawing: isThawing(snapshot),
    byId: new Map(animals.map((animal) => [animal.id, animal])),
    counts: forSpecies(() => 0),
    waterDistance: new Uint16Array(terrain.length),
    heights: new Uint16Array(terrain.length),
    fireDistance: new Uint8Array(terrain.length).fill(NO_FIRE),
    crowd: new Uint16Array(terrain.length),
    blocks: makeBlocks(width, height),
    events: [],
  };
  for (const animal of animals) {
    world.counts[animal.species]++;
    enter(world, animal);
  }
  watchWater(world);
  watchHeights(world);
  watchFire(world);
  return world;
}

export function addAnimal(
  world: World,
  species: Species,
  at: number,
  details: Partial<Animal> = {},
): Animal {
  const id = world.nextId++;
  const animal: Animal = {
    id,
    species,
    mother: 0,
    generation: 1,
    young: 0,
    ...firstGenes(tickKey(world.seed, 0), id),
    age: TRAITS[species].adultAge,
    from: at,
    at,
    since: world.tick,
    until: world.tick,
    activity: 'idle',
    facing: 1,
    food: FULL,
    water: FULL,
    rest: FULL,
    other: 0,
    destination: at,
    breedsAt: 0,
    huntEnds: 0,
    huntsAt: 0,
    ...details,
  };
  world.animals.push(animal);
  world.byId.set(animal.id, animal);
  world.counts[species]++;
  enter(world, animal);
  return animal;
}

/** The array is only cleaned up at the end of a tick, because the tick is still going through it. */
export function removeAnimal(world: World, animal: Animal): void {
  if (!world.byId.delete(animal.id)) return;
  world.counts[animal.species]--;
  leave(world, animal);
}

/** Brings an animal back that was taken away. */
export function returnAnimal(world: World, animal: Animal): void {
  Object.assign(animal, { from: animal.at, since: world.tick, until: world.tick + 1 });
  // They stay in the order of their ids.
  const later = world.animals.findIndex(({ id }) => id > animal.id);
  world.animals.splice(later < 0 ? world.animals.length : later, 0, animal);
  world.byId.set(animal.id, animal);
  world.counts[animal.species]++;
  enter(world, animal);
}

/** Where land animals can live: on the ground, and not shut in without water if there is any. */
function findHomes(world: World): number[] {
  const { terrain, waterDistance } = world;
  const ground = [...terrain.keys()].filter((at) => isDry(world, at));
  const homes = ground.filter((at) => cell(waterDistance, at) !== NO_WATER);
  return homes.length > 0 ? homes : ground;
}

/** Where animals of a species can begin to live. They like some places more, if there are any. */
export function homesFor(world: World, species: Species): number[] {
  const { terrain } = world;
  const { lives } = TRAITS[species];
  const homes =
    lives === 'land'
      ? findHomes(world)
      : [...terrain.keys()].filter((at) =>
          // Birds need land to find something to eat.
          lives === 'water' ? terrain[at] === Terrain.water : isWalkable(cell(terrain, at)),
        );
  if (lives === 'air') {
    const trees = [...terrain.keys()].filter((at) => terrain[at] === Terrain.tree);
    return trees.length > 0 ? trees : homes;
  }
  const liked = homes.filter((at) => likes(world, species, at));
  // Without water, there is nothing for ducks and frogs.
  return liked.length > 0 || lives === 'shore' ? liked : homes;
}

export function createWorld(setup: WorldSetup): World {
  const { seed, size, settings } = setup;
  const { terrain } = setup;
  const world = restoreWorld({
    seed,
    size,
    settings,
    tick: 0,
    terrain,
    plants: new Uint8Array(terrain.length),
    dug: new Uint8Array(terrain.length),
    animals: [],
    nextId: 1,
    missingSince: forSpecies(() => -1),
    weather: 'clear',
    weatherEnds: 0,
    ...firstWind(seed),
    moisture: usualMoisture(0),
    snow: 0,
    ice: new Uint8Array(terrain.length),
    fire: new Uint8Array(terrain.length),
    embers: new Uint8Array(terrain.length),
    blaze: null,
    disaster: null,
    quietUntil: 0,
    flood: new Uint8Array(terrain.length),
    cracks: new Uint8Array(terrain.length),
  });

  const key = tickKey(seed, 0);
  terrain.forEach((kind, at) => {
    if (canGrow(kind)) world.plants[at] = 40 + draw(key, at, Draw.startPlants, 61);
  });
  for (const species of SPECIES) {
    const { adultAge, lifespan } = TRAITS[species];
    const free = setup.animals[species] > 0 ? homesFor(world, species) : [];
    for (let count = 0; count < setup.animals[species]; count++) {
      if (free.length === 0 || world.animals.length >= world.capacity) break;
      const id = world.nextId;
      const need = (which: number) => 5000 + draw(key, id * 3 + which, Draw.startNeed, 5000);
      addAnimal(world, species, free[draw(key, id, Draw.startPlace, free.length)] as number, {
        age: adultAge + draw(key, id, Draw.startAge, Math.trunc(lifespan / 2)),
        food: need(0),
        water: need(1),
        rest: need(2),
      });
    }
  }
  return world;
}
