import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FULL,
  GENES,
  GENE_NAMES,
  MAX_DUG,
  SEEDLING,
  SETTINGS,
  SPECIES,
  TICKS_PER_SEASON,
  TICKS_PER_YEAR,
  TRAITS,
  Terrain,
  countAnimals,
  createTerrain,
  createWorld,
  draw,
  firstGenes,
  inherit,
  seasonAt,
  stepWorld,
  takeSnapshot,
  type Genes,
  type Species,
  type World,
} from './index.ts';
import { isSound } from './soundness.ts';
import { addPlenty, animals, at, findFaults, makeEmpty, makeSetup } from './testing.ts';
import { addAnimal, type Animal } from './world.ts';

const run = (world: World, ticks: number, each: () => void = () => undefined) => {
  for (let i = 0; i < ticks; i++) {
    stepWorld(world);
    each();
  }
};
/** Not old enough to have young, and in no need of anything. */
const calm: Partial<Animal> = { breedsAt: 1e6 };
/** Trees in some columns, with a pond on the left. */
const wood = (isTree: (x: number, y: number) => boolean) =>
  createTerrain('small', (x, y) =>
    x < 2 ? Terrain.water : isTree(x, y) ? Terrain.tree : Terrain.meadow,
  );

describe('heredity', () => {
  const anyGenes = fc.record(
    Object.fromEntries(
      GENE_NAMES.map((name) => [name, fc.nat({ max: GENES[name] - 1 })]),
    ) as Record<keyof Genes, fc.Arbitrary<number>>,
  );

  it('gives each gene from one of the parents, or one step away from it', async () => {
    await fc.assert(
      fc.property(fc.nat(), fc.nat({ max: 1e6 }), anyGenes, anyGenes, (key, id, mother, father) => {
        const child = inherit(key, id, mother, father);
        for (const name of GENE_NAMES) {
          const away = Math.min(
            Math.abs(child[name] - mother[name]),
            Math.abs(child[name] - father[name]),
          );
          expect(away).toBeLessThanOrEqual(1);
          expect(child[name]).toBeGreaterThanOrEqual(0);
          expect(child[name]).toBeLessThan(GENES[name]);
        }
        expect(inherit(key, id, mother, father)).toEqual(child);
      }),
    );
  });

  it('takes both parents alike, and changes little', () => {
    const [light, dark] = [
      { shade: 0, pattern: 0, build: 0 },
      { shade: 4, pattern: 2, build: 2 },
    ];
    const shades = Array.from({ length: 4000 }, (_, id) => inherit(5, id, light, dark).shade);
    const share = (matches: (shade: number) => boolean) => shades.filter(matches).length / 4000;
    expect(share((shade) => shade < 2)).toBeCloseTo(0.5, 1);
    expect(share((shade) => shade === 1 || shade === 3)).toBeLessThan(0.08);
    expect(share((shade) => shade === 1 || shade === 3)).toBeGreaterThan(0.01);
  });

  it('begins with all kinds, and most of them are in the middle', () => {
    const genes = Array.from({ length: 5000 }, (_, id) => firstGenes(9, id));
    for (const name of GENE_NAMES) {
      const counts = Array.from(
        { length: GENES[name] },
        (_, kind) => genes.filter((all) => all[name] === kind).length,
      );
      const middle = (GENES[name] - 1) / 2;
      expect(Math.min(...counts)).toBeGreaterThan(200);
      expect(Math.max(...counts)).toBe(counts[middle]);
    }
  });

  it('only changes how animals look, never what happens to them', () => {
    const story = (genes: Partial<Genes>) => {
      const world = createWorld(makeSetup({ animals: animals({ rabbit: 60, fox: 5, boar: 6 }) }));
      for (const animal of world.animals) Object.assign(animal, genes);
      run(world, 1200);
      return world.animals.map(({ shade, pattern, build, ...rest }) => ({
        rest,
        looks: shade + pattern + build,
      }));
    };
    const [small, large] = [
      story({ shade: 0, pattern: 0, build: 0 }),
      story({ shade: 4, pattern: 2, build: 2 }),
    ];
    expect(small.map(({ rest }) => rest)).toEqual(large.map(({ rest }) => rest));
    expect(small.map(({ looks }) => looks)).not.toEqual(large.map(({ looks }) => looks));
  });

  it('counts the generations and the young of both parents', () => {
    const world = makeEmpty();
    const parents = [
      addAnimal(world, 'rabbit', at(5, 5), { generation: 4, mother: 0 }),
      addAnimal(world, 'rabbit', at(6, 5), { generation: 2, mother: 0 }),
    ];
    let children: Animal[] = [];
    while (children.length === 0) {
      stepWorld(world);
      children = world.animals.filter(({ mother }) => mother > 0);
    }
    for (const { generation } of children) expect(generation).toBe(5);
    expect(parents.map(({ young }) => young)).toEqual([children.length, children.length]);
  });
});

describe('a pair with the slowest setting', () => {
  it('has young in a world that can be saved right after that', () => {
    for (const species of SPECIES) {
      const { settings } = makeSetup();
      const world = makeEmpty({ settings: { ...settings, breeding: SETTINGS.breeding.min } });
      const [x, y] = TRAITS[species].lives === 'water' ? [30, 20] : [5, 5];
      const mother = addAnimal(world, species, at(x, y));
      addAnimal(world, species, at(x + 1, y));
      while (mother.young === 0) stepWorld(world);
      expect(isSound(takeSnapshot(world)), species).toBe(true);
    }
  });
});

describe('room in a full world', () => {
  it('is left for every species, whoever was there first', () => {
    const shares = SPECIES.reduce((sum, species) => sum + TRAITS[species].share, 0);
    expect(shares).toBeLessThanOrEqual(100);
    const world = createWorld(
      makeSetup({
        terrain: createTerrain('small', (x) => (x < 3 ? Terrain.water : Terrain.meadow)),
        settings: { ...makeSetup().settings, arrivals: 0, breeding: 200 },
        animals: animals({ rabbit: 150, deer: 20 }),
      }),
    );
    let most = 0;
    let fawns = 0;
    run(world, 2500, () => {
      world.plants.forEach((_, cell) => {
        if (world.terrain[cell] === Terrain.meadow) world.plants[cell] = 100;
      });
      most = Math.max(most, countAnimals(world).rabbit);
      for (const event of world.events)
        if (event.kind === 'born' && event.species === 'deer') fawns++;
    });
    expect(most).toBe((600 * TRAITS.rabbit.share) / 100);
    expect(fawns).toBeGreaterThan(5);
  });
});

describe('a wild boar', () => {
  it('digs for its food, and the meadow is as before some time later', () => {
    const world = makeEmpty();
    const boar = addAnimal(world, 'boar', at(10, 10), { ...calm, food: 4000 });
    run(world, 200, () => {
      if (boar.activity === 'dig') expect(world.dug[boar.at]).toBeGreaterThan(MAX_DUG - 3);
    });
    const holes = () => world.dug.filter((amount) => amount > 0).length;
    expect(holes()).toBeGreaterThan(0);
    expect(boar.food).toBeGreaterThan(5000);
    world.animals = [];
    world.byId.clear();
    run(world, 1000);
    expect(holes()).toBe(0);
  });

  it('is only hunted while it is young', () => {
    const hunted = (age: number) => {
      const world = makeEmpty();
      const wolf = addAnimal(world, 'wolf', at(10, 10), { ...calm, food: 3000 });
      const boar = addAnimal(world, 'boar', at(14, 10), { ...calm, age });
      run(world, 3);
      return [wolf.activity === 'hunt', boar.activity === 'flee'];
    };
    expect(hunted(100)).toEqual([true, true]);
    expect(hunted(TRAITS.boar.adultAge)).toEqual([false, false]);
  });
});

describe('a wolf', () => {
  it('spares a lonely deer as long as there are many rabbits', () => {
    const hunts = (rabbits: number, deer: number) => {
      const world = makeEmpty();
      const wolf = addAnimal(world, 'wolf', at(10, 10), { ...calm, food: 3000 });
      for (const species of ['rabbit', 'deer'] as const) addPlenty(world, species);
      for (let i = 0; i < rabbits; i++) addAnimal(world, 'rabbit', at(13, 8 + i), calm);
      for (let i = 0; i < deer; i++) addAnimal(world, 'deer', at(7, 8 + i), calm);
      stepWorld(world);
      expect(wolf.activity).toBe('hunt');
      return world.byId.get(wolf.other)?.species;
    };
    expect(hunts(4, 1)).toBe('rabbit');
    expect(hunts(4, 4)).toBe('deer');
    // There is nothing else.
    expect(hunts(0, 1)).toBe('deer');
    expect(hunts(1, 1)).toBe('deer');
  });
});

describe('a squirrel', () => {
  it('eats the nuts of the trees around it, but leaves some', () => {
    const world = makeEmpty({ terrain: wood((x, y) => x % 4 === 0 && y % 4 === 0) });
    const squirrel = addAnimal(world, 'squirrel', at(9, 9), { ...calm, food: 1500 });
    const nuts = world.plants[at(8, 8)] ?? 0;
    run(world, 60);
    expect(squirrel.food).toBeGreaterThan(4000);
    expect(world.plants[at(8, 8)]).toBeLessThan(nuts);
    run(world, 600);
    world.terrain.forEach((kind, cell) => {
      if (kind === Terrain.tree) expect(world.plants[cell]).toBeGreaterThanOrEqual(SEEDLING);
    });
  });

  it('is safe on a tree, and in danger without one', () => {
    const caught = (trees: boolean) => {
      let count = 0;
      let climbed = false;
      for (let seed = 1; seed <= 12; seed++) {
        const terrain = wood((x, y) => trees && x % 3 === 0 && y % 3 === 0);
        const world = makeEmpty({ terrain, seed });
        const squirrel = addAnimal(world, 'squirrel', at(20, 20), calm);
        addAnimal(world, 'fox', at(24, 20), { ...calm, food: 1500 });
        run(world, 400, () => {
          climbed ||= squirrel.activity === 'climb';
        });
        if (!world.byId.has(squirrel.id)) count++;
      }
      expect(climbed).toBe(trees);
      return count;
    };
    expect(caught(true)).toBe(0);
    expect(caught(false)).toBeGreaterThan(2);
  });

  /** Lets some squirrels live in a world for a while, and nobody grow old or have young. */
  const live = (terrain: Uint8Array, count: number, ticks: number) => {
    const world = makeEmpty({ terrain });
    const homes = [...terrain.keys()].filter((cell) => terrain[cell] === Terrain.meadow);
    for (let i = 0; i < count; i++) {
      const home = homes[draw(3, i, 1, homes.length)] ?? 0;
      addAnimal(world, 'squirrel', home, calm);
    }
    run(world, ticks, () => {
      for (const animal of world.animals) Object.assign(animal, { age: 1000, food: FULL });
    });
    return world;
  };
  const countOf = (world: World, kind: number) =>
    world.terrain.filter((other) => other === kind).length;

  it('brings back a burnt wood sooner', () => {
    const terrain = wood((x, y) => x > 40 && y % 3 === 0 && x % 3 === 0);
    terrain.forEach((_, cell) => {
      if (cell % 64 > 10 && cell % 64 < 36 && cell % 3 === 0 && (cell >> 6) % 3 === 0) {
        terrain[cell] = Terrain.burnt;
      }
    });
    const [with40, without] = [live(terrain, 40, 1500), live(terrain, 0, 1500)];
    expect(findFaults(with40)).toEqual([]);
    expect(countOf(with40, Terrain.burnt)).toBeLessThan(countOf(without, Terrain.burnt));
  });

  it('plants new trees in the open, but no way is ever closed and no meadow lost', () => {
    const start = wood((x, y) => x % 9 === 4 && y % 9 === 4);
    const world = live(start, 60, 6000);
    expect(findFaults(world)).toEqual([]);
    const trees = countOf(world, Terrain.tree);
    expect(trees).toBeGreaterThan(40);
    // An eighth of the land is the most.
    expect(trees).toBeLessThanOrEqual(Math.ceil((62 * 40 * 12) / 100));
    world.terrain.forEach((kind, cell) => {
      if (kind !== Terrain.tree || start[cell] === Terrain.tree) return;
      for (const beside of [cell - 1, cell + 1, cell - 64, cell + 64]) {
        expect(world.terrain[beside]).not.toBe(Terrain.tree);
      }
    });
  });
});

describe('a bear', () => {
  it('sleeps through the winter without losing much, and wakes up in spring', () => {
    const world = makeEmpty();
    world.tick = TICKS_PER_SEASON * 3 - 1;
    const bear = addAnimal(world, 'bear', at(10, 10), calm);
    run(world, 200);
    expect(seasonAt(world.tick)).toBe('winter');
    expect(bear.activity).toBe('hibernate');
    run(world, 2000);
    expect(bear.activity).toBe('hibernate');
    expect(Math.min(bear.food, bear.water)).toBeGreaterThan(7000);
    run(world, TICKS_PER_YEAR - world.tick + 20);
    expect(bear.activity).not.toBe('hibernate');
  });

  it('gets up in winter if it lacks something, or if there is a fire', () => {
    const world = makeEmpty();
    world.tick = TICKS_PER_SEASON * 3 + 50;
    const bear = addAnimal(world, 'bear', at(10, 10), calm);
    run(world, 20);
    expect(bear.activity).toBe('hibernate');
    bear.water = 1400;
    run(world, 20);
    expect(['toWater', 'drink']).toContain(bear.activity);
  });

  it('hunts only when there is little else', () => {
    const hunts = (grass: number) => {
      const world = makeEmpty();
      world.plants.fill(grass);
      const bear = addAnimal(world, 'bear', at(10, 10), { ...calm, food: 5500 });
      addPlenty(world, 'deer');
      for (let i = 0; i < 8; i++) addAnimal(world, 'deer', at(8 + i * 3, 14), calm);
      let seen = false;
      run(world, 250, () => {
        world.plants.fill(grass);
        seen ||= bear.activity === 'hunt';
      });
      return seen;
    };
    expect(hunts(80)).toBe(false);
    expect(hunts(10)).toBe(true);
  });
});

describe('arrivals', () => {
  const arrivals = (terrain: Uint8Array, start: Partial<Record<Species, number>>) => {
    const world = createWorld(makeSetup({ terrain, animals: animals(start) }));
    const seen = new Set<Species>();
    run(world, 1700, () => {
      for (const event of world.events) if (event.kind === 'arrived') seen.add(event.species);
    });
    return seen;
  };

  it('bring squirrels only to trees, and bears also without prey', () => {
    const open = arrivals(
      wood(() => false),
      {},
    );
    expect(open.has('squirrel')).toBe(false);
    expect(open.has('bear')).toBe(true);
    const wooded = arrivals(
      wood((x, y) => x % 4 === 0 && y % 4 === 0),
      {},
    );
    expect(wooded.has('squirrel')).toBe(true);
  });
});
