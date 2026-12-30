import type { Intervention, Stroke } from './actions.ts';
import { cell } from './cells.ts';
import { FULL, MAX_ANIMALS, WORLD_SIZES, type WorldSize } from './limits.ts';
import { NO_FIRE, watchFire } from './nature.ts';
import { Draw, draw, tickKey } from './random.ts';
import type { Settings } from './settings.ts';
import { SPECIES, TRAITS, forSpecies, type Species } from './species.ts';
import { NO_WATER, findWaterDistance, isFertile, isWalkable } from './terrain.ts';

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
] as const;
export type Activity = (typeof ACTIVITIES)[number];

export interface Animal {
  /** Never used again, so that an animal can be followed. */
  readonly id: number;
  readonly species: Species;
  /** 0 if the mother is not known. */
  readonly mother: number;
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

export const WEATHERS = ['clear', 'rain', 'drought'] as const;
export type Weather = (typeof WEATHERS)[number];

export type WorldEvent =
  | { kind: 'born'; at: number; species: Species; mother: number; count: number }
  | { kind: 'died'; at: number; id: number; species: Species; cause: Cause }
  | { kind: 'caught'; at: number; id: number; species: Species; hunter: Species }
  /** The last one of a species has died. */
  | { kind: 'gone'; at: number; species: Species }
  | { kind: 'arrived'; at: number; species: Species; count: number }
  /** A user took it away. */
  | { kind: 'removed'; id: number }
  | { kind: 'weather'; weather: Weather }
  | { kind: 'fire'; at: number }
  /** How many cells have burnt since it started. */
  | { kind: 'fireEnded'; at: number; count: number };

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
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  settings: Settings;
  tick: number;
  readonly terrain: Uint8Array;
  /** Grass on meadows, berries on bushes. */
  readonly plants: Uint8Array;
  /** In the order of their ids. */
  animals: Animal[];
  nextId: number;
  /** Since when there have been too few of a species to have young, or -1. */
  readonly missingSince: Record<Species, number>;
  weather: Weather;
  /** The tick when rain or drought is over. */
  weatherEnds: number;
  /** For how many more ticks a cell burns. */
  readonly fire: Uint8Array;
  /** How many cells further a fire can spread from here. */
  readonly embers: Uint8Array;
  /** Where the fire began, and how many cells have caught it. One at a time. */
  blaze: { at: number; burnt: number } | null;

  /** What can be undone. */
  readonly strokes: Stroke[];
  /** All that the user did, or `null` if that was too much to remember. */
  interventions: Intervention[] | null;

  /** What follows from the rest. */
  readonly byId: Map<number, Animal>;
  readonly waterDistance: Uint16Array;
  /** Steps to the closest fire, or `NO_FIRE`. */
  readonly fireDistance: Uint8Array;
  /** How many animals are on a cell. All of them may be on the same one. */
  readonly crowd: Uint16Array;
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
  | 'nextId'
  | 'weather'
  | 'weatherEnds'
  | 'fire'
  | 'embers'
> {
  size: WorldSize;
  animals: readonly Readonly<Animal>[];
  missingSince: Readonly<Record<Species, number>>;
  blaze: Readonly<{ at: number; burnt: number }> | null;
}

export function takeSnapshot(world: World): Snapshot {
  const { seed, settings, tick, nextId, weather, weatherEnds, blaze } = world;
  const sizes = Object.keys(WORLD_SIZES) as WorldSize[];
  return {
    seed,
    size: sizes.find((size) => WORLD_SIZES[size].width === world.width) ?? 'medium',
    settings,
    tick,
    terrain: world.terrain.slice(),
    plants: world.plants.slice(),
    animals: world.animals.map((animal) => ({ ...animal })),
    nextId,
    missingSince: { ...world.missingSince },
    weather,
    weatherEnds,
    fire: world.fire.slice(),
    embers: world.embers.slice(),
    blaze: blaze && { ...blaze },
  };
}

/** Goes on from a snapshot, exactly as the world would have gone on itself. */
export function restoreWorld(snapshot: Snapshot): World {
  const { size, blaze, ...rest } = snapshot;
  const { width, height } = WORLD_SIZES[size];
  const animals = snapshot.animals.map((animal) => ({ ...animal }));
  const terrain = snapshot.terrain.slice();
  const world: World = {
    ...rest,
    width,
    height,
    terrain,
    plants: snapshot.plants.slice(),
    animals,
    missingSince: { ...snapshot.missingSince },
    fire: snapshot.fire.slice(),
    embers: snapshot.embers.slice(),
    blaze: blaze && { ...blaze },
    strokes: [],
    interventions: [],
    byId: new Map(animals.map((animal) => [animal.id, animal])),
    waterDistance: findWaterDistance(terrain, width, height),
    fireDistance: new Uint8Array(terrain.length).fill(NO_FIRE),
    crowd: new Uint16Array(terrain.length),
    events: [],
  };
  for (const { at } of animals) world.crowd[at] = cell(world.crowd, at) + 1;
  watchFire(world);
  return world;
}

export function addAnimal(
  world: World,
  species: Species,
  at: number,
  details: Partial<Animal> = {},
): Animal {
  const animal: Animal = {
    id: world.nextId++,
    species,
    mother: 0,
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
  world.crowd[at] = cell(world.crowd, at) + 1;
  return animal;
}

/** The array is only cleaned up at the end of a tick, because the tick is still going through it. */
export function removeAnimal(world: World, animal: Animal): void {
  if (!world.byId.delete(animal.id)) return;
  world.crowd[animal.at] = cell(world.crowd, animal.at) - 1;
}

/** Brings an animal back that was taken away. */
export function returnAnimal(world: World, animal: Animal): void {
  Object.assign(animal, { from: animal.at, since: world.tick, until: world.tick + 1 });
  // They stay in the order of their ids.
  const later = world.animals.findIndex(({ id }) => id > animal.id);
  world.animals.splice(later < 0 ? world.animals.length : later, 0, animal);
  world.byId.set(animal.id, animal);
  world.crowd[animal.at] = cell(world.crowd, animal.at) + 1;
}

/** Where animals can live: on the ground, and not shut in without water if there is any. */
export function findHomes({ terrain, waterDistance }: World): number[] {
  const ground = [...terrain.keys()].filter((at) => isWalkable(cell(terrain, at)));
  const homes = ground.filter((at) => cell(waterDistance, at) !== NO_WATER);
  return homes.length > 0 ? homes : ground;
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
    animals: [],
    nextId: 1,
    missingSince: forSpecies(() => -1),
    weather: 'clear',
    weatherEnds: 0,
    fire: new Uint8Array(terrain.length),
    embers: new Uint8Array(terrain.length),
    blaze: null,
  });

  const key = tickKey(seed, 0);
  terrain.forEach((kind, at) => {
    if (isFertile(kind)) world.plants[at] = 40 + draw(key, at, Draw.startPlants, 61);
  });
  const free = findHomes(world);
  for (const species of SPECIES) {
    const { adultAge, lifespan } = TRAITS[species];
    for (let count = 0; count < setup.animals[species]; count++) {
      if (free.length === 0 || world.animals.length >= MAX_ANIMALS) break;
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
