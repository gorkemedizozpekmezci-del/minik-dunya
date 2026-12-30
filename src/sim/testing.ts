import * as fc from 'fast-check';
import { BRUSH_SIZES, GROUND_BRUSHES, type Brush, type Intervention } from './actions.ts';
import { cell } from './cells.ts';
import { FULL, MAX_ANIMALS, MAX_PLANTS, MAX_SEED, WORLD_SIZES } from './limits.ts';
import { Draw, draw } from './random.ts';
import { DEFAULT_SETTINGS, SETTINGS, SETTING_NAMES, type Settings } from './settings.ts';
import { SPECIES, TRAITS, forSpecies, type Species } from './species.ts';
import { Terrain, createTerrain, findWaterDistance, isFertile, isWalkable } from './terrain.ts';
import { WEATHERS, createWorld, type World, type WorldSetup } from './world.ts';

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
    deer: fc.nat({ max: 60 }),
    fox: fc.nat({ max: 40 }),
    wolf: fc.nat({ max: 30 }),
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
      fc.record({ kind: fc.constant('undo' as const) }),
    ),
  }),
  { maxLength: 25 },
);

/** What is wrong with a world. Always nothing, whatever happens in it. */
export function findFaults(world: World): string[] {
  const faults: string[] = [];
  const { terrain, plants, crowd, animals, byId, tick, settings, fire } = world;
  const expect = (holds: boolean, what: string) => {
    if (!holds) faults.push(`tick ${tick}: ${what}`);
  };
  const counted = new Uint16Array(terrain.length);
  for (const animal of animals) {
    const { id, species, from, at: here, since, until, food, water, rest, age } = animal;
    const name = `${species} ${id}`;
    counted[here] = cell(counted, here) + 1;
    expect(byId.get(id) === animal, `${name} is not known by its id`);
    expect(isWalkable(terrain[here] ?? Terrain.water), `${name} is off the meadow`);
    expect(isWalkable(terrain[from] ?? Terrain.water), `${name} came from off the meadow`);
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
  expect(byId.size === animals.length, 'someone is known who is not there');
  expect(animals.length <= MAX_ANIMALS, `there are ${animals.length} animals`);
  expect(
    counted.every((count, index) => count === crowd[index]),
    'the crowd is counted wrongly',
  );
  expect(
    plants.every(
      (amount, index) => amount <= (isFertile(terrain[index] ?? Terrain.water) ? MAX_PLANTS : 0),
    ),
    'plants are where it cannot be',
  );
  expect(
    animals.every(({ id }, index) => id > (animals[index - 1]?.id ?? 0)),
    'the animals are not in the order of their ids',
  );
  expect(
    fire.every(
      (ticks, index) =>
        ticks === 0 ||
        isFertile(terrain[index] ?? Terrain.water) ||
        terrain[index] === Terrain.tree,
    ),
    'a fire is where nothing can burn',
  );
  expect(fire.some((ticks) => ticks > 0) === (world.blaze !== null), 'the fire is not known');
  const ways = findWaterDistance(terrain, world.width, world.height);
  expect(
    world.waterDistance.every((distance, index) => distance === ways[index]),
    'the way to water is out of date',
  );
  return faults;
}
