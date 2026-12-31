import * as fc from 'fast-check';
import { BRUSH_SIZES, GROUND_BRUSHES, type Brush, type Intervention } from './actions.ts';
import { cell } from './cells.ts';
import { FULL, MAX_PLANTS, MAX_SEED, WORLD_SIZES } from './limits.ts';
import { canBe } from './habitat.ts';
import { wayAshore } from './ice.ts';
import { visitNear } from './presence.ts';
import { Draw, draw } from './random.ts';
import { DEFAULT_SETTINGS, SETTINGS, SETTING_NAMES, type Settings } from './settings.ts';
import { SPECIES, TRAITS, forSpecies, type Species } from './species.ts';
import { Terrain, canGrow, createTerrain, findWaterDistance, isFertile } from './terrain.ts';
import {
  DISASTERS,
  WEATHERS,
  addAnimal,
  createWorld,
  type World,
  type WorldSetup,
} from './world.ts';

const { width: WIDTH } = WORLD_SIZES.small;

/** The cell at a place of a small map. */
export const at = (x: number, y: number) => y * WIDTH + x;

/** So many of some species, and none of the others. */
export const animals = (counts: Partial<Record<Species, number>>) =>
  forSpecies((species) => counts[species] ?? 0);

/** A small meadow with a pond in its middle. */
export function makeSetup(overrides: Partial<WorldSetup> = {}): WorldSetup {
  return {
    seed: 1,
    size: 'small',
    settings: DEFAULT_SETTINGS,
    terrain: createTerrain('small', (x, y) =>
      x >= 28 && x < 36 && y >= 17 && y < 23 ? Terrain.water : Terrain.meadow,
    ),
    animals: animals({ rabbit: 40, fox: 4 }),
    ...overrides,
  };
}

/** A world without animals, to put some into it. Nobody arrives. */
export function makeEmpty(overrides: Partial<WorldSetup> = {}): World {
  return createWorld(
    makeSetup({
      animals: animals({}),
      settings: { ...DEFAULT_SETTINGS, arrivals: 0 },
      ...overrides,
    }),
  );
}

/** Puts so many of a species into a far corner that hunters do not have to spare it. */
export function addPlenty(world: World, species: Species): void {
  const count = Math.ceil((world.capacity * TRAITS[species].share) / 400);
  for (let i = 0; i < count; i++) addAnimal(world, species, at(63, 39), { breedsAt: 1e6 });
}

const anySettings = fc.record(
  Object.fromEntries(
    SETTING_NAMES.map((name) => {
      const { min, max } = SETTINGS[name];
      return [name, fc.oneof(fc.integer({ min, max }), fc.constantFrom(min, max))];
    }),
  ),
) as fc.Arbitrary<Settings>;

/** Any setup that a user could make: all settings, water and obstacles anywhere, crowds. */
export const anySetup: fc.Arbitrary<WorldSetup> = fc.record({
  seed: fc.integer({ min: 0, max: MAX_SEED }),
  size: fc.constant('small' as const),
  settings: anySettings,
  terrain: fc
    .record({ map: fc.nat(), water: fc.nat({ max: 50 }), other: fc.nat({ max: 50 }) })
    .map(({ map, water, other }) =>
      createTerrain('small', (x, y) => {
        const value = draw(map, at(x, y), Draw.map, 100);
        if (value < water) return Terrain.water;
        return value < water + other ? 2 + draw(map, at(x, y), Draw.growth, 5) : Terrain.meadow;
      }),
    ),
  animals: fc.record({
    rabbit: fc.nat({ max: 200 }),
    squirrel: fc.nat({ max: 60 }),
    deer: fc.nat({ max: 60 }),
    boar: fc.nat({ max: 40 }),
    fox: fc.nat({ max: 40 }),
    wolf: fc.nat({ max: 30 }),
    bear: fc.nat({ max: 20 }),
    songbird: fc.nat({ max: 40 }),
    hawk: fc.nat({ max: 15 }),
    owl: fc.nat({ max: 15 }),
    fish: fc.nat({ max: 40 }),
    duck: fc.nat({ max: 40 }),
    frog: fc.nat({ max: 40 }),
  }),
});

const place = fc.nat({ max: WIDTH * WORLD_SIZES.small.height - 1 });

/** Anything that a user could do to a small world, and when. */
export const anyActions: fc.Arbitrary<Intervention[]> = fc.array(
  fc.record({
    tick: fc.nat({ max: 50 }),
    action: fc.oneof(
      {
        weight: 5,
        arbitrary: fc.record({
          kind: fc.constant('brush' as const),
          brush: fc.constantFrom<Brush[]>(...GROUND_BRUSHES, ...SPECIES, 'remove', 'fire'),
          size: fc.constantFrom(...BRUSH_SIZES),
          stroke: fc.nat({ max: 4 }),
          places: fc.array(place, { maxLength: 60 }),
        }),
      },
      fc.record({ kind: fc.constant('weather' as const), weather: fc.constantFrom(...WEATHERS) }),
      fc.record({ kind: fc.constant('settings' as const), settings: anySettings }),
      fc.record({
        kind: fc.constant('disaster' as const),
        disaster: fc.constantFrom(...DISASTERS),
        at: place,
      }),
      fc.record({ kind: fc.constant('calm' as const) }),
      fc.record({ kind: fc.constant('undo' as const) }),
    ),
  }),
  { maxLength: 25 },
);

/** What is wrong with a world. Always nothing, whatever happens in it. */
export function findFaults(world: World): string[] {
  const faults: string[] = [];
  const { terrain, plants, dug, crowd, animals, byId, tick, settings, fire, ice } = world;
  const expect = (holds: boolean, what: string) => {
    if (!holds) faults.push(`tick ${tick}: ${what}`);
  };
  const counted = new Uint16Array(terrain.length);
  for (const animal of animals) {
    const { id, species, from, at: here, since, until, food, water, rest, age } = animal;
    const name = `${species} ${id}`;
    counted[here] = cell(counted, here) + 1;
    expect(byId.get(id) === animal, `${name} is not known by its id`);
    expect(canBe(world, species, here), `${name} is where it cannot be`);
    expect(canBe(world, species, from), `${name} came from where it cannot be`);
    const [dx, dy] = [
      Math.abs((here % world.width) - (from % world.width)),
      Math.abs(Math.trunc(here / world.width) - Math.trunc(from / world.width)),
    ];
    expect(dx <= 1 && dy <= 1, `${name} jumped`);
    expect(since <= tick && until > tick, `${name} is in the wrong time: ${since} to ${until}`);
    for (const need of [food, water, rest]) {
      expect(Number.isInteger(need) && need >= 0 && need <= FULL, `${name} has a need of ${need}`);
    }
    expect(food > 0 && water > 0, `${name} should be dead`);
    expect(age * 100 < TRAITS[species].lifespan * settings.lifespan, `${name} is too old: ${age}`);
  }
  expect(
    ice.every((frozen, index) => frozen === 0 || terrain[index] === Terrain.water),
    'ice is where there is no water',
  );
  expect(
    animals.every(
      ({ species, at: here }) =>
        TRAITS[species].lives !== 'land' || wayAshore(world, here) !== null,
    ),
    'an animal cannot get off the ice',
  );
  expect(
    dug.every((holes, index) => holes === 0 || terrain[index] === Terrain.meadow),
    'someone has dug where there is no meadow',
  );
  expect(
    SPECIES.every(
      (species) =>
        world.counts[species] === animals.filter((animal) => animal.species === species).length,
    ),
    'the species are counted wrongly',
  );
  expect(byId.size === animals.length, 'someone is known who is not there');
  expect(animals.length <= world.capacity, `there are ${animals.length} animals`);
  expect(
    counted.every((count, index) => count === crowd[index]),
    'the crowd is counted wrongly',
  );
  const found = animals.filter((animal) => {
    let times = 0;
    visitNear(world, animal.species, animal.at, 0, (other) => {
      if (other === animal) times++;
    });
    return times === 1;
  });
  expect(
    found.length === animals.length && world.blocks.flat().length === animals.length,
    'an animal is not found where it is',
  );
  expect(
    plants.every(
      (amount, index) => amount <= (canGrow(terrain[index] ?? Terrain.rock) ? MAX_PLANTS : 0),
    ),
    'plants are where it cannot be',
  );
  expect(
    animals.every(({ id }, index) => id > (animals[index - 1]?.id ?? 0)),
    'the animals are not in the order of their ids',
  );
  expect(
    fire.every((ticks, index) => ticks === 0 || isFertile(terrain[index] ?? Terrain.water)),
    'a fire is where nothing can burn',
  );
  const { flood, disaster } = world;
  expect(
    flood.every(
      (wet, index) =>
        wet === 0 ||
        (disaster?.kind === 'flood' &&
          fire[index] === 0 &&
          terrain[index] !== Terrain.water &&
          terrain[index] !== Terrain.rock),
    ),
    'a flood is where it cannot be',
  );
  expect(fire.some((ticks) => ticks > 0) === (world.blaze !== null), 'the fire is not known');
  const ways = findWaterDistance(
    terrain,
    world.width,
    world.height,
    world.thawing ? undefined : ice,
    world.flood,
  );
  expect(
    world.waterDistance.every((distance, index) => distance === ways[index]),
    'the way to water is out of date',
  );
  return faults;
}
