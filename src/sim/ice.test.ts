import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyAction, type Brush } from './actions.ts';
import { cell } from './cells.ts';
import { isFirm, wayAshore } from './ice.ts';
import {
  Terrain,
  createTerrain,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type World,
} from './index.ts';
import { animals, anySetup, at, findFaults, makeEmpty, makeSetup } from './testing.ts';
import { NO_WATER } from './terrain.ts';
import { addAnimal, createWorld } from './world.ts';

/** The middle of the winter, and the middle of the spring after it. */
const COLD = 8400;
const WARM = 10_800;

function freezeUp(world: World, ticks = 400): World {
  world.tick = COLD;
  for (let i = 0; i < ticks; i++) stepWorld(world);
  return world;
}
const frozen = ({ ice }: World) => ice.reduce((sum, cell) => sum + cell, 0);
const use = (world: World, brush: Brush, places: number[], stroke = 1) => {
  applyAction(world, { kind: 'brush', brush, size: 0, stroke, places });
};

describe('ice', () => {
  it('covers the shallow water in winter, and leaves places to drink', () => {
    const world = freezeUp(makeEmpty());
    // The pond is eight by six cells. Its middle is too deep.
    expect(frozen(world)).toBeGreaterThan(20);
    for (const deep of [at(31, 19), at(32, 20)]) expect(world.ice[deep]).toBe(0);
    for (const shore of [at(27, 19), at(30, 16), at(36, 21), at(33, 23)]) {
      expect(world.waterDistance[shore]).toBeLessThan(6);
    }
    expect(findFaults(world)).toEqual([]);
    // Water is still water below it.
    expect(world.terrain[at(28, 17)]).toBe(Terrain.water);
  });

  it('never closes a pond, however small it is', () => {
    const world = freezeUp(
      makeEmpty({
        terrain: createTerrain('small', (x, y) =>
          x % 7 < 1 + (y % 3) && y % 6 < 2 ? Terrain.water : Terrain.meadow,
        ),
      }),
    );
    expect(frozen(world)).toBeGreaterThan(20);
    expect(world.waterDistance.every((distance) => distance !== NO_WATER)).toBe(true);
  });

  it('carries animals, who drink at its edge', () => {
    const world = freezeUp(makeEmpty());
    const shore = [17, 18, 19, 20, 21, 22]
      .map((y) => at(27, y))
      .find((here) => cell(world.waterDistance, here) > 1);
    const deer = addAnimal(world, 'deer', shore ?? 0, { water: 1000, breedsAt: 1e6 });
    let onIce = false;
    for (let i = 0; i < 200; i++) {
      stepWorld(world);
      if (cell(world.ice, deer.at) > 0) onIce = true;
      expect(findFaults(world)).toEqual([]);
    }
    expect(onIce).toBe(true);
    expect(deer.water).toBeGreaterThan(5000);
  });

  it('melts in spring, and nobody can hold it up', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const world = freezeUp(makeEmpty({ seed }));
      const spots = [...world.ice.keys()].filter((here) => cell(world.ice, here) > 0);
      for (const [index, spot] of spots.entries()) {
        // Asleep, thirsty, hungry and curious ones, on all of the ice.
        const need = [{ rest: 10 }, { water: 500 }, { food: 500 }, {}][index % 4];
        const species = (['rabbit', 'deer', 'fox', 'wolf'] as const)[index % 4] ?? 'rabbit';
        addAnimal(world, species, spot, { ...need, breedsAt: 1e6 });
      }
      world.tick = WARM;
      const leaving = new Set<number>();
      let ticks = 0;
      for (; frozen(world) > 0; ticks++) {
        stepWorld(world);
        expect(findFaults(world)).toEqual([]);
        for (const { id, activity } of world.animals) if (activity === 'ashore') leaving.add(id);
        expect(ticks).toBeLessThan(400);
        // Nobody goes back onto it.
        for (const { at: here, from, activity } of world.animals) {
          if (cell(world.ice, here) > 0 && here !== from) expect(activity).toBe('ashore');
        }
      }
      expect(leaving.size).toBeGreaterThan(spots.length / 2);
      expect(world.animals.every(({ at: here }) => world.terrain[here] !== Terrain.water)).toBe(
        true,
      );
    }
  });

  it('can be drunk from while it melts', () => {
    const world = freezeUp(makeEmpty());
    applyAction(world, { kind: 'weather', weather: 'rain' });
    expect(world.thawing).toBe(true);
    expect(world.waterDistance[at(27, 19)]).toBe(1);
    expect(findFaults(world)).toEqual([]);
  });

  it('knows the way to the land', () => {
    const world = makeEmpty();
    for (const x of [28, 29, 30]) world.ice[at(x, 19)] = 1;
    expect(wayAshore(world, at(30, 19))).toEqual([30, 29, 28, 27].map((x) => at(x, 19)));
    expect(wayAshore(world, at(5, 5))).toEqual([at(5, 5)]);
    world.ice[at(28, 19)] = 0;
    expect(wayAshore(world, at(30, 19))).toBeNull();
    expect(isFirm(world, at(28, 19))).toBe(false);
  });

  it('gives way to brushes, and nobody is left behind on it', () => {
    const world = freezeUp(makeEmpty());
    const spots = [...world.ice.keys()].filter((here) => cell(world.ice, here) > 0);
    for (const spot of spots) addAnimal(world, 'rabbit', spot, { breedsAt: 1e6 });
    // Rocks all around the pond, then on all that is left of the open water.
    const ring: number[] = [];
    for (let y = 16; y <= 23; y++) {
      for (let x = 27; x <= 36; x++) {
        if (x === 27 || x === 36 || y === 16 || y === 23) ring.push(at(x, y));
      }
    }
    use(world, 'rock', ring);
    expect(findFaults(world)).toEqual([]);
    const open = [...world.terrain.keys()].filter(
      (here) => world.terrain[here] === Terrain.water && world.ice[here] === 0,
    );
    use(world, 'meadow', open, 2);
    expect(findFaults(world)).toEqual([]);
    for (let i = 0; i < 50; i++) stepWorld(world);
    expect(findFaults(world)).toEqual([]);
  });

  it('is kept in a snapshot, also when it melts', () => {
    const world = freezeUp(createWorld(makeSetup({ animals: animals({ deer: 30 }) })));
    world.tick = WARM - 1;
    for (let i = 0; i < 20; i++) stepWorld(world);
    const again = restoreWorld(takeSnapshot(world));
    for (let i = 0; i < 100; i++) {
      stepWorld(world);
      stepWorld(again);
    }
    expect(takeSnapshot(again)).toEqual(takeSnapshot(world));
  });

  it('leaves every world in order, whatever its map is', async () => {
    await fc.assert(
      fc.property(anySetup, fc.constantFrom(7300, 9250), (setup, tick) => {
        const world = createWorld(setup);
        world.tick = tick;
        for (let i = 0; i < 160; i++) {
          stepWorld(world);
          if (i % 5 === 0) expect(findFaults(world)).toEqual([]);
        }
      }),
      { numRuns: 25 },
    );
  });
});
