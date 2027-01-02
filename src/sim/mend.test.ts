import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyAction, replay, type Mend } from './actions.ts';
import { Terrain, fingerprint, isSound, restoreWorld, stepWorld, takeSnapshot } from './index.ts';
import { MAX_PLANTS, cellCount } from './limits.ts';
import { TERRAIN_KINDS } from './terrain.ts';
import { anyActions, anySetup, at, findFaults, makeEmpty } from './testing.ts';
import { addAnimal } from './world.ts';

const mend = (changes: Partial<Mend>): Mend => ({
  kind: 'mend',
  cells: [],
  taken: [],
  returned: [],
  ...changes,
});

describe('a mend', () => {
  it('gives cells their ground back, and the way to the water with it', () => {
    const world = makeEmpty();
    applyAction(world, { kind: 'brush', brush: 'water', size: 0, stroke: 1, places: [at(5, 5)] });
    expect(world.waterDistance[at(7, 5)]).toBe(2);
    applyAction(world, mend({ cells: [{ at: at(5, 5), kind: Terrain.meadow, plants: 33 }] }));
    expect(world.terrain[at(5, 5)]).toBe(Terrain.meadow);
    expect(world.plants[at(5, 5)]).toBe(33);
    expect(world.waterDistance[at(7, 5)]).toBeGreaterThan(10);
    // Nothing grows on a rock, whatever the list says.
    applyAction(world, mend({ cells: [{ at: at(5, 5), kind: Terrain.rock, plants: 33 }] }));
    expect(world.plants[at(5, 5)]).toBe(0);
    expect(findFaults(world)).toEqual([]);
  });

  it('takes animals away, and brings others back as they were', () => {
    const world = makeEmpty();
    const [stays, goes] = [addAnimal(world, 'deer', at(9, 9)), addAnimal(world, 'deer', at(8, 9))];
    const later = addAnimal(world, 'deer', at(7, 9), { food: 4321 });
    applyAction(world, { kind: 'brush', brush: 'remove', size: 0, stroke: 1, places: [at(9, 9)] });
    const before = { ...stays };
    const action = mend({ taken: [goes.id, 999], returned: [before] });
    applyAction(world, action);
    expect(world.animals.map(({ id }) => id)).toEqual([stays.id, later.id]);
    expect(world.byId.get(stays.id)).toMatchObject({ species: 'deer', at: at(9, 9) });
    expect(world.events).toEqual([{ kind: 'removed', id: goes.id }]);
    stepWorld(world);
    // The list can be used again after going back in time.
    expect(action.returned[0]).toBe(before);
    expect(before).toEqual(stays);
    expect(findFaults(world)).toEqual([]);
  });

  it('brings nobody back twice, from nowhere, into a full world or to where they cannot live', () => {
    const world = makeEmpty();
    const deer = addAnimal(world, 'deer', at(9, 9), { until: 1 });
    applyAction(
      world,
      mend({
        returned: [
          deer,
          { ...deer, id: 50 },
          { ...deer, id: 0, at: cellCount('small') },
          { ...deer, id: 0, at: -1 },
        ],
      }),
    );
    expect(world.animals).toEqual([deer]);

    const fish = addAnimal(world, 'fish', at(30, 20));
    applyAction(world, mend({ taken: [fish.id] }));
    applyAction(world, {
      kind: 'brush',
      brush: 'meadow',
      size: 3,
      stroke: 1,
      places: [at(29, 18), at(33, 18), at(29, 21), at(33, 21), at(31, 20)],
    });
    expect(world.terrain).not.toContain(Terrain.water);
    applyAction(world, mend({ returned: [fish] }));
    expect(world.animals).toEqual([deer]);
    expect(world.counts.fish).toBe(0);
    expect(findFaults(world)).toEqual([]);

    applyAction(world, mend({ taken: [deer.id] }));
    while (world.animals.length < world.capacity) addAnimal(world, 'rabbit', at(1, 1));
    applyAction(world, mend({ returned: [deer] }));
    expect(world.byId.has(deer.id)).toBe(false);
  });

  it('leads to the same world for those who have only seen a snapshot', async () => {
    const cells = cellCount('small');
    await fc.assert(
      fc.property(
        anySetup,
        anyActions,
        fc.array(
          fc.record({
            at: fc.nat({ max: cells - 1 }),
            kind: fc.nat({ max: TERRAIN_KINDS - 1 }),
            plants: fc.nat({ max: MAX_PLANTS }),
          }),
          { maxLength: 60 },
        ),
        fc.array(fc.nat(), { maxLength: 10 }),
        (setup, actions, mended, chosen) => {
          const log = actions.sort((a, b) => a.tick - b.tick);
          const world = replay(setup, log, 51, stepWorld);
          const pick = () =>
            chosen.flatMap((number) => world.animals[number % world.animals.length] ?? []);
          const returned = pick().map((animal) => ({ ...animal }));
          applyAction(world, mend({ taken: returned.map(({ id }) => id) }));
          for (let i = 0; i < 10; i++) stepWorld(world);
          const copy = restoreWorld(structuredClone(takeSnapshot(world)));
          const action = mend({ cells: mended, taken: pick().map(({ id }) => id), returned });
          for (const one of [world, copy]) applyAction(one, structuredClone(action));
          expect(isSound(takeSnapshot(world))).toBe(true);
          for (let i = 0; i < 30; i++) for (const one of [world, copy]) stepWorld(one);
          expect(findFaults(world)).toEqual([]);
          expect(fingerprint(copy)).toBe(fingerprint(world));
        },
      ),
      { numRuns: 20 },
    );
  });
});
