import { describe, expect, it } from 'vitest';
import { applyAction, type Brush } from './actions.ts';
import { cell } from './cells.ts';
import { canBe, isReed, isSafe } from './habitat.ts';
import {
  SPECIES,
  TRAITS,
  Terrain,
  countAnimals,
  createTerrain,
  createWorld,
  isSound,
  stepWorld,
  takeSnapshot,
  type Species,
  type World,
} from './index.ts';
import { animals, at, findFaults, makeEmpty, makeSetup } from './testing.ts';
import { addAnimal, type Animal } from './world.ts';

const run = (world: World, ticks: number, each: () => void = () => undefined) => {
  for (let i = 0; i < ticks; i++) {
    stepWorld(world);
    each();
  }
};
let strokes = 0;
const use = (world: World, brush: Brush, places: number[], stroke = ++strokes) => {
  applyAction(world, { kind: 'brush', brush, size: 0, stroke, places });
};
const kinds = (world: World, kind: number) =>
  [...world.terrain.keys()].filter((here) => world.terrain[here] === kind);
/** Not old enough to have young, and in no need of anything. */
const calm: Partial<Animal> = { breedsAt: 1e6 };
const hungry: Partial<Animal> = { ...calm, food: 2000 };
/** In a day of 1200 ticks. The night begins at 840. */
const [MORNING, NIGHT, WINTER, SPRING] = [100, 900, 8400, 10_800];
const WATERY: readonly Species[] = ['fish', 'duck', 'frog'];

describe('where animals can be', () => {
  it('is one rule for each way of life', () => {
    const world = makeEmpty({
      terrain: createTerrain('small', (x) => (x < 7 ? x : Terrain.meadow)),
    });
    const placesOf = (species: Species) =>
      [0, 1, 2, 3, 4, 5, 6].filter((kind) => canBe(world, species, at(kind, 0)));
    const { meadow, water, sand, bush } = Terrain;
    expect(placesOf('rabbit')).toEqual([meadow, sand, bush]);
    expect(placesOf('fish')).toEqual([water]);
    expect(placesOf('duck')).toEqual([meadow, water, sand, bush]);
    expect(placesOf('frog')).toEqual(placesOf('duck'));
    expect(placesOf('hawk')).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // Ice carries those on land, and closes nothing for the others.
    world.ice[at(1, 0)] = 1;
    expect(SPECIES.filter((species) => canBe(world, species, at(1, 0)))).toEqual([...SPECIES]);
  });

  it('is the same for brushes', () => {
    const world = makeEmpty();
    for (const species of SPECIES) use(world, species, [at(5, 5), at(31, 19)]);
    const counts = countAnimals(world);
    for (const species of SPECIES) {
      const { lives } = TRAITS[species];
      expect(counts[species], species).toBe(lives === 'air' || lives === 'shore' ? 2 : 1);
    }
    run(world, 50);
    expect(findFaults(world)).toEqual([]);
    expect(isSound(takeSnapshot(world))).toBe(true);
  });

  it('is where they begin: birds on trees, ducks and frogs at the water', () => {
    const terrain = createTerrain('small', (x) =>
      x < 9 ? Terrain.water : x > 60 ? Terrain.tree : Terrain.meadow,
    );
    const counts = animals({ songbird: 9, owl: 3, fish: 9, duck: 9, frog: 9 });
    const world = createWorld(makeSetup({ terrain, animals: counts }));
    expect(countAnimals(world)).toEqual(counts);
    for (const { species, at: here } of world.animals) {
      const x = here % 64;
      if (TRAITS[species].lives === 'air') expect(x).toBeGreaterThan(60);
      else if (species === 'fish') expect(x).toBeLessThan(9);
      else expect([9, 10]).toContain(x);
    }
  });

  it('is nowhere without water, or for birds without land', () => {
    const some = animals({ fish: 5, duck: 5, frog: 5, hawk: 5 });
    const dry = createWorld(makeSetup({ terrain: createTerrain('small'), animals: some }));
    expect(countAnimals(dry)).toEqual(animals({ hawk: 5 }));
    const terrain = createTerrain('small', () => Terrain.water);
    const sea = createWorld(makeSetup({ terrain, animals: some }));
    expect(countAnimals(sea)).toEqual(animals({ fish: 5 }));
  });
});

describe('the last water', () => {
  const puddle = () =>
    makeEmpty({
      terrain: createTerrain('small', (x, y) =>
        y === 5 && (x === 5 || x === 6) ? Terrain.water : Terrain.meadow,
      ),
    });

  it.each(WATERY)('stays as long as there is a %s', (species) => {
    const world = puddle();
    const animal = addAnimal(world, species, at(5, 5), calm);
    use(world, 'sand', [at(5, 5), at(6, 5)]);
    expect(kinds(world, Terrain.water)).toEqual([at(6, 5)]);
    if (species === 'fish') expect(animal.at).toBe(at(6, 5));
    applyAction(world, { kind: 'undo' });
    expect(kinds(world, Terrain.water)).toEqual([at(5, 5), at(6, 5)]);
    stepWorld(world);
    expect(findFaults(world)).toEqual([]);
    use(world, 'remove', [animal.at]);
    use(world, 'sand', [at(5, 5), at(6, 5)]);
    expect(kinds(world, Terrain.water)).toEqual([]);
  });

  it('may go when only others are there, and the last land when only fish are', () => {
    const world = puddle();
    addAnimal(world, 'rabbit', at(9, 9), calm);
    addAnimal(world, 'hawk', at(9, 9), calm);
    use(world, 'sand', [at(5, 5), at(6, 5)]);
    expect(kinds(world, Terrain.water)).toEqual([]);

    const terrain = createTerrain('small', (x, y) => (x + y === 0 ? 0 : Terrain.water));
    const sea = makeEmpty({ terrain });
    addAnimal(sea, 'fish', at(9, 9), calm);
    use(sea, 'water', [at(0, 0)]);
    expect(kinds(sea, Terrain.meadow)).toEqual([]);
    run(sea, 50);
    expect(findFaults(sea)).toEqual([]);
  });

  it('comes back with an undo of what was painted before someone swam there', () => {
    const world = makeEmpty({ terrain: createTerrain('small') });
    use(world, 'water', [at(5, 5)]);
    const fish = addAnimal(world, 'fish', at(5, 5), calm);
    applyAction(world, { kind: 'undo' });
    expect(kinds(world, Terrain.water)).toEqual([at(5, 5)]);
    expect(canBe(world, 'fish', fish.at)).toBe(true);
    stepWorld(world);
    expect(findFaults(world)).toEqual([]);
  });
});

describe('ice', () => {
  it('neither harms nor holds fish, ducks and frogs, and they do not hold it', () => {
    const world = makeEmpty();
    const spots = kinds(world, Terrain.water);
    for (const spot of spots) for (const species of WATERY) addAnimal(world, species, spot, calm);
    const before = world.animals.length;
    world.tick = WINTER;
    let below = 0;
    run(world, 500, () => {
      expect(findFaults(world)).toEqual([]);
      for (const { species, at: here } of world.animals) {
        if (species === 'fish' && cell(world.ice, here) > 0) below++;
      }
    });
    expect(below).toBeGreaterThan(100);
    expect(world.animals).toHaveLength(before);
    world.tick = SPRING;
    run(world, 300);
    expect(world.ice.some((frozen) => frozen > 0)).toBe(false);
    expect(findFaults(world)).toEqual([]);
  });

  it('lets frogs sleep, and ducks find open water', () => {
    const world = makeEmpty();
    const frog = addAnimal(world, 'frog', at(27, 19), calm);
    const duck = addAnimal(world, 'duck', at(27, 20), hungry);
    world.tick = WINTER;
    run(world, 500);
    expect(frog.activity).toBe('hibernate');
    expect(duck.food).toBeGreaterThan(4000);
  });
});

describe('a flock', () => {
  it.each(['songbird', 'fish'] as const)('of %s needs no other one to have young', (species) => {
    const world = makeEmpty();
    const flock = addAnimal(world, species, at(30, 20));
    while (flock.young === 0 && world.tick < 2000) stepWorld(world);
    expect(countAnimals(world)[species]).toBe(2);
    const child = world.animals[1];
    expect(child).toMatchObject({ mother: flock.id, generation: 2 });
    expect(flock.young).toBe(1);
  });

  it('of songbirds spreads flowers and bushes, but not everywhere', () => {
    const world = makeEmpty();
    for (let i = 0; i < 12; i++) addAnimal(world, 'songbird', at(5 + i * 4, 10), calm);
    let flowers = 0;
    run(world, 3000, () => {
      flowers = Math.max(flowers, world.dug.filter((amount) => amount > 0).length);
      for (const bird of world.animals) bird.age = 1000;
    });
    expect(flowers).toBeGreaterThan(10);
    const bushes = kinds(world, Terrain.bush).length;
    expect(bushes).toBeGreaterThan(3);
    expect(bushes).toBeLessThan((64 * 40) / 10);
    expect(findFaults(world)).toEqual([]);
  });
});

describe('birds of prey', () => {
  const hunts = (hunter: Species, prey: Species, tick: number, age?: number) => {
    const world = makeEmpty();
    const on = prey === 'frog' ? at(20, 20) : at(20, 5);
    addAnimal(world, hunter, on - 4, { ...hungry, breedsAt: 1e6 });
    for (let i = 0; i < 4; i++) {
      addAnimal(world, prey, on + i, { ...calm, rest: 9000, ...(age !== undefined && { age }) });
    }
    world.tick = tick;
    let caught = false;
    run(world, 120, () => {
      caught ||= world.events.some((event) => event.kind === 'caught');
    });
    return caught;
  };

  it('hunt by day as hawks, and at night as owls', () => {
    expect(hunts('hawk', 'rabbit', MORNING)).toBe(true);
    expect(hunts('hawk', 'rabbit', NIGHT)).toBe(false);
    expect(hunts('owl', 'frog', NIGHT)).toBe(true);
    expect(hunts('owl', 'frog', MORNING)).toBe(false);
  });

  it('are too small for grown rabbits if they are owls', () => {
    expect(hunts('owl', 'rabbit', NIGHT, 2000)).toBe(false);
    expect(hunts('owl', 'rabbit', NIGHT, 100)).toBe(true);
  });

  it('live on mice when there is nothing else, but never get full of them', () => {
    for (const [species, tick] of [
      ['hawk', MORNING],
      ['owl', NIGHT],
    ] as const) {
      const world = makeEmpty();
      const bird = addAnimal(world, species, at(10, 10), hungry);
      world.tick = tick;
      const grass = world.plants.slice();
      run(world, 250);
      expect(bird.food).toBeGreaterThan(3000);
      expect(bird.food).toBeLessThan(6500);
      expect(world.plants.every((amount, here) => amount >= cell(grass, here))).toBe(true);
    }
  });

  it('fly over water, rocks and fire', () => {
    const terrain = createTerrain('small', (x) =>
      x < 8 ? Terrain.meadow : x < 10 ? Terrain.water : x < 12 ? Terrain.rock : Terrain.tree,
    );
    const world = makeEmpty({ terrain });
    const owl = addAnimal(world, 'owl', at(7, 10), { ...calm, rest: 500 });
    world.tick = MORNING;
    run(world, 200);
    expect(world.terrain[owl.at]).toBe(Terrain.tree);
    expect(owl.activity).toBe('rest');
  });
});

describe('a refuge', () => {
  it('is another one for every kind of prey', () => {
    const world = makeEmpty();
    world.terrain[at(5, 5)] = Terrain.bush;
    world.terrain[at(9, 5)] = Terrain.tree;
    const safe = (species: Species, here: number, hunter: Species) =>
      isSafe(world, addAnimal(world, species, here), here, hunter);
    expect(safe('rabbit', at(5, 5), 'hawk')).toBe(true);
    expect(safe('rabbit', at(5, 5), 'fox')).toBe(false);
    expect(safe('squirrel', at(8, 5), 'hawk')).toBe(true);
    expect(safe('songbird', at(9, 5), 'hawk')).toBe(true);
    expect(safe('songbird', at(12, 5), 'hawk')).toBe(false);
    expect(safe('frog', at(30, 20), 'owl')).toBe(true);
    expect(safe('duck', at(27, 20), 'fox')).toBe(false);
    expect(safe('deer', at(5, 5), 'wolf')).toBe(false);
    const water = kinds(world, Terrain.water);
    const reeds = water.filter((here) => isReed(world, here));
    expect(reeds.length).toBeGreaterThan(4);
    expect(reeds.length).toBeLessThan(20);
    for (const here of water) expect(safe('fish', here, 'bear')).toBe(reeds.includes(here));
    world.ice[at(31, 17)] = 1;
    expect(safe('fish', at(31, 17), 'bear')).toBe(true);
    expect(safe('duck', at(31, 17), 'fox')).toBe(false);
  });
});

describe('food from the water', () => {
  it('is fished by bears from the shore', () => {
    const world = makeEmpty();
    const bear = addAnimal(world, 'bear', at(26, 20), { ...calm, food: 5900 });
    for (let i = 0; i < 12; i++) addAnimal(world, 'fish', at(28 + (i % 8), 19), calm);
    let caught = 0;
    run(world, 1000, () => {
      expect(world.terrain[bear.at]).toBe(Terrain.meadow);
      for (const event of world.events) if (event.kind === 'caught') caught++;
    });
    expect(caught).toBeGreaterThan(0);
    expect(findFaults(world)).toEqual([]);
  });

  it('feeds fish, ducks and frogs', () => {
    const world = makeEmpty();
    const eaters = WATERY.map((species) => addAnimal(world, species, at(30, 18), hungry));
    const seen = new Set<string>();
    run(world, 300, () => {
      for (const { species, activity } of eaters) seen.add(`${species} ${activity}`);
    });
    expect([...seen]).toEqual(expect.arrayContaining(['fish dabble', 'duck dabble', 'frog snap']));
    for (const { food } of eaters) expect(food).toBeGreaterThan(5000);
  });
});
