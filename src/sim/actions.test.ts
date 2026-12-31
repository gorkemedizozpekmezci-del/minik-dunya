import { describe, expect, it } from 'vitest';
import {
  MAX_UNDO,
  applyAction,
  brushCells,
  replay,
  type Brush,
  type BrushSize,
} from './actions.ts';
import {
  Terrain,
  countAnimals,
  createTerrain,
  createWorld,
  fingerprint,
  stepWorld,
  type World,
} from './index.ts';
import { animals, at, findFaults, makeEmpty, makeSetup } from './testing.ts';
import { addAnimal } from './world.ts';

let strokes = 0;
const use = (
  world: World,
  brush: Brush,
  places: number[],
  size: BrushSize = 0,
  stroke = ++strokes,
) => {
  applyAction(world, { kind: 'brush', brush, size, stroke, places });
};
const undo = (world: World) => {
  applyAction(world, { kind: 'undo' });
};
const kinds = (world: World, kind: number) =>
  [...world.terrain.keys()].filter((index) => world.terrain[index] === kind);

describe('a brush', () => {
  it('is round, and ends at the edge of the map', () => {
    const map = { width: 64, height: 40 };
    expect(brushCells(map, at(5, 5), 0)).toEqual([at(5, 5)]);
    expect(brushCells(map, at(5, 5), 1)).toHaveLength(9);
    expect(brushCells(map, at(5, 5), 3)).toHaveLength(37);
    expect(brushCells(map, at(5, 5), 3)).not.toContain(at(2, 2));
    expect(brushCells(map, at(0, 0), 1)).toEqual([at(0, 0), at(1, 0), at(0, 1), at(1, 1)]);
    expect(brushCells(map, at(63, 39), 3).every((cell) => cell % 64 > 59)).toBe(true);
  });

  it('changes the ground, and the way to the water with it', () => {
    const world = makeEmpty();
    use(world, 'water', [at(5, 5), at(6, 5)], 1);
    expect(kinds(world, Terrain.water).length).toBe(8 * 6 + 12);
    // Something also grows in new water.
    expect(world.plants[at(5, 5)]).toBeGreaterThan(20);
    expect(world.waterDistance[at(9, 5)]).toBe(2);
    use(world, 'sand', [at(5, 5)], 3);
    expect(world.waterDistance[at(9, 5)]).toBeGreaterThan(10);
    use(world, 'meadow', [at(5, 5)]);
    expect(world.plants[at(5, 5)]).toBe(60);
    expect(findFaults(world)).toEqual([]);
  });

  it('plants woods with gaps, which stay when it goes over them again', () => {
    const world = makeEmpty();
    use(world, 'rock', [at(10, 10)], 3);
    use(world, 'tree', [at(10, 10), at(12, 10)], 3);
    const trees = kinds(world, Terrain.tree);
    expect(trees.length).toBeGreaterThan(8);
    expect(trees.length).toBeLessThan(30);
    expect(kinds(world, Terrain.rock)).toEqual([]);
    use(world, 'tree', [at(10, 10)], 3);
    expect(kinds(world, Terrain.tree)).toEqual(trees);
    // The smallest one always plants a tree.
    use(world, 'tree', [at(20, 30), at(21, 30), at(22, 30)]);
    expect(kinds(world, Terrain.tree)).toHaveLength(trees.length + 3);
  });

  it('moves animals to the closest place where they can stand', () => {
    const world = makeEmpty();
    const deer = addAnimal(world, 'deer', at(10, 10), { from: at(9, 10), until: 4 });
    const beside = addAnimal(world, 'deer', at(12, 10), { from: at(11, 10), until: 4 });
    use(world, 'water', [at(10, 10)], 1);
    expect([at(10, 8), at(8, 10), at(12, 10), at(10, 12)]).toContain(deer.at);
    expect(deer.from).toBe(deer.at);
    expect(beside).toMatchObject({ at: at(12, 10), from: at(12, 10) });
    stepWorld(world);
    expect(findFaults(world)).toEqual([]);
  });

  it('never takes the last piece of land from the animals', () => {
    const terrain = createTerrain('small', (x, y) =>
      x < 2 && y === 0 ? Terrain.meadow : Terrain.water,
    );
    const world = makeEmpty({ terrain });
    const rabbit = addAnimal(world, 'rabbit', at(0, 0));
    use(world, 'water', [at(0, 0), at(1, 0)]);
    expect(kinds(world, Terrain.meadow)).toEqual([at(1, 0)]);
    expect(rabbit.at).toBe(at(1, 0));
    stepWorld(world);
    expect(findFaults(world)).toEqual([]);
    use(world, 'remove', [at(1, 0)]);
    use(world, 'water', [at(1, 0)]);
    expect(kinds(world, Terrain.meadow)).toEqual([]);
  });

  it('puts a fire out where it paints', () => {
    const world = makeEmpty();
    use(world, 'fire', [at(10, 10)]);
    expect(world.blaze).not.toBeNull();
    use(world, 'meadow', [at(10, 10)], 1);
    expect(world.blaze).toBeNull();
    expect(world.events).toContainEqual({ kind: 'fireEnded', at: at(10, 10), count: 1 });
  });

  it('puts adults on the ground, but not into the water or into a full world', () => {
    const world = makeEmpty();
    use(world, 'wolf', [at(10, 10), at(30, 20), at(12, 10)]);
    expect(countAnimals(world)).toEqual(animals({ wolf: 2 }));
    stepWorld(world);
    expect(findFaults(world)).toEqual([]);
    const full = makeEmpty();
    use(
      full,
      'rabbit',
      Array.from({ length: 700 }, () => at(3, 3)),
    );
    expect(full.animals).toHaveLength(600);
  });

  it('ignores places that are not on the map', () => {
    const world = makeEmpty();
    use(world, 'water', [-1, 64 * 40, 2.5, NaN], 3);
    use(world, 'fox', [-1, 64 * 40]);
    expect(kinds(world, Terrain.water)).toHaveLength(8 * 6);
    expect(world.strokes).toEqual([]);
  });
});

describe('an undo', () => {
  it('takes back one stroke after the other, each as a whole', () => {
    const world = makeEmpty();
    const before = world.terrain.slice();
    const plants = world.plants.slice();
    use(world, 'water', [at(5, 5)], 1, 900);
    use(world, 'water', [at(6, 5), at(7, 5)], 1, 900);
    const lake = world.terrain.slice();
    use(world, 'rock', [at(6, 5)], 3, 901);
    undo(world);
    expect(world.terrain).toEqual(lake);
    undo(world);
    expect(world.terrain).toEqual(before);
    expect(world.plants).toEqual(plants);
    undo(world);
    expect(world.terrain).toEqual(before);
    expect(findFaults(world)).toEqual([]);
  });

  it('takes animals away again, and brings back those that were removed', () => {
    const world = makeEmpty();
    use(world, 'deer', [at(5, 5), at(6, 6)]);
    use(world, 'fox', [at(50, 5)]);
    const [first, second] = world.animals;
    use(world, 'remove', [at(5, 5)], 1);
    expect(countAnimals(world)).toEqual(animals({ fox: 1 }));
    expect(world.events).toEqual([
      { kind: 'removed', id: first?.id },
      { kind: 'removed', id: second?.id },
    ]);
    // The ground may be another one by now.
    use(world, 'sand', [at(50, 30)]);
    for (let i = 0; i < 9; i++) stepWorld(world);
    undo(world);
    undo(world);
    expect(countAnimals(world)).toEqual(animals({ deer: 2, fox: 1 }));
    expect(world.animals.slice(0, 2)).toEqual([first, second]);
    stepWorld(world);
    expect(findFaults(world)).toEqual([]);
    undo(world);
    undo(world);
    // Only a fawn that was born in the meantime is still there.
    expect(world.animals.every(({ mother }) => mother !== 0)).toBe(true);
  });

  it('does not bring an animal back into the water, or into a full world', () => {
    const world = makeEmpty();
    use(world, 'deer', [at(5, 5)], 0, 910);
    use(world, 'remove', [at(5, 5)], 0, 911);
    world.terrain[at(5, 5)] = Terrain.rock;
    undo(world);
    expect(world.animals).toHaveLength(1);
    expect(world.animals[0]?.at).not.toBe(at(5, 5));

    const full = makeEmpty();
    use(full, 'deer', [at(5, 5)]);
    use(full, 'remove', [at(5, 5)]);
    for (let i = 0; i < full.capacity; i++) addAnimal(full, 'rabbit', at(5, 5));
    undo(full);
    expect(countAnimals(full).deer).toBe(0);
  });

  it('puts out a fire, and skips one that is over', () => {
    const world = makeEmpty();
    use(world, 'rock', [at(3, 3)]);
    use(world, 'fire', [at(10, 10)], 1);
    stepWorld(world);
    undo(world);
    expect(world.blaze).toBeNull();
    expect(world.terrain[at(3, 3)]).toBe(Terrain.rock);
    use(world, 'fire', [at(20, 10)]);
    while (world.blaze) stepWorld(world);
    undo(world);
    expect(world.terrain[at(3, 3)]).toBe(Terrain.meadow);
  });

  it('remembers only so many strokes', () => {
    const world = makeEmpty();
    for (let i = 0; i < MAX_UNDO + 5; i++) use(world, 'rock', [at(i, 0)]);
    for (let i = 0; i < MAX_UNDO + 5; i++) undo(world);
    expect(kinds(world, Terrain.rock)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('the log of all actions', () => {
  it('leads to the same world again', () => {
    const setup = makeSetup();
    const world = createWorld(setup);
    const middle = at(20, 10);
    const plan: Record<number, () => void> = {
      0: () => {
        use(world, 'wolf', [middle, at(22, 10)]);
      },
      40: () => {
        use(world, 'tree', [middle, middle + 4], 3, 950);
        use(world, 'tree', [middle + 8], 3, 950);
      },
      41: () => {
        applyAction(world, { kind: 'weather', weather: 'drought' });
      },
      90: () => {
        use(world, 'fire', [middle], 1);
      },
      130: () => {
        use(world, 'remove', [at(40, 20)], 3);
        undo(world);
      },
      150: () => {
        applyAction(world, { kind: 'weather', weather: 'rain' });
      },
    };
    while (world.tick <= 300) {
      plan[world.tick]?.();
      stepWorld(world);
    }
    const log = structuredClone(world.interventions ?? []);
    expect(log).toHaveLength(8);
    const again = replay(setup, log, world.tick, stepWorld);
    expect(fingerprint(again)).toBe(fingerprint(world));
    // Without them it is another world.
    expect(fingerprint(replay(setup, log.slice(0, 5), world.tick, stepWorld))).not.toBe(
      fingerprint(world),
    );
  });

  it('is given up when it gets too long', () => {
    const world = makeEmpty();
    world.interventions = new Array(50_000).fill({ tick: 0, action: { kind: 'undo' } }) as never;
    undo(world);
    expect(world.interventions).toBeNull();
    undo(world);
    expect(world.interventions).toBeNull();
  });
});
