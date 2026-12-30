import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  MAX_TICK,
  SETTINGS,
  Terrain,
  applyAction,
  createWorld,
  fingerprint,
  isSound,
  replay,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type Animal,
  type Snapshot,
} from './index.ts';
import { anyActions, anySetup, at, findFaults, makeSetup } from './testing.ts';

function snapshotAt(tick: number): Snapshot {
  const world = createWorld(makeSetup());
  while (world.tick < tick) stepWorld(world);
  return takeSnapshot(world);
}

describe('a snapshot', () => {
  it('goes on like the world itself, whatever has happened before', async () => {
    await fc.assert(
      fc.property(anySetup, anyActions, (setup, actions) => {
        const log = actions.sort((a, b) => a.tick - b.tick);
        const world = replay(setup, log, 51, stepWorld);
        const snapshot = takeSnapshot(world);
        expect(isSound(snapshot)).toBe(true);
        const copy = restoreWorld(snapshot);
        expect(fingerprint(copy)).toBe(fingerprint(world));
        for (let i = 0; i < 40; i++) {
          stepWorld(world);
          stepWorld(copy);
          expect(copy.events).toEqual(world.events);
        }
        expect(findFaults(copy)).toEqual([]);
        expect(fingerprint(copy)).toBe(fingerprint(world));
        // Neither of them has changed what was saved.
        expect(fingerprint(restoreWorld(snapshot))).toBe(
          fingerprint(replay(setup, log, 51, stepWorld)),
        );
      }),
      { numRuns: 40 },
    );
  });

  it('is only used if the engine can go on from it', () => {
    const good = snapshotAt(300);
    expect(isSound(good)).toBe(true);
    const cells = (from: Uint8Array, cell: number, value: number) => {
      const changed = from.slice();
      changed[cell] = value;
      return changed;
    };
    const pond = at(30, 20);
    const first = (changes: Partial<Animal>): Partial<Snapshot> => ({
      animals: good.animals.map((animal, index) =>
        index === 0 ? { ...animal, ...changes } : animal,
      ),
    });
    const wrong: Record<string, Partial<Snapshot>> = {
      'another size': { size: 'medium' },
      'a map that is too short': { terrain: good.terrain.slice(1) },
      'fire that is too long': { fire: new Uint8Array(good.fire.length + 1) },
      'a time that is not whole': { tick: 300.5 },
      'a time before the start': { tick: -1 },
      'a time after the end': { tick: MAX_TICK + 1 },
      'no next id': { nextId: 0 },
      'weather without an end': { weatherEnds: 1_000_000 },
      'a loss in the future': { missingSince: { ...good.missingSince, wolf: 301 } },
      'unknown ground': { terrain: cells(good.terrain, 0, 7) },
      'too much grass': { plants: cells(good.plants, 0, 101) },
      'grass in the water': { plants: cells(good.plants, pond, 1) },
      'embers without a fire': { embers: cells(good.embers, 0, 1) },
      'burning water': { fire: cells(good.fire, pond, 5), blaze: { at: 0, burnt: 1 } },
      'a fire that nobody knows': { fire: cells(good.fire, 0, 5) },
      'a fire that is not there': { blaze: { at: 0, burnt: 1 } },
      'a fire from outside': { fire: cells(good.fire, 0, 5), blaze: { at: -1, burnt: 1 } },
      'a crowd': { animals: new Array<Animal>(601).fill(good.animals[0] as Animal) },
      'the same animal twice': { animals: [good.animals[0], good.animals[0]] as Animal[] },
      'an animal from the future': first({ id: good.nextId }),
      'an animal in the water': first({ at: pond, from: pond }),
      'an animal outside': first({ at: good.terrain.length }),
      'an animal from nowhere': first({ from: -1 }),
      'an animal that jumps': first({ at: 0, from: 2 }),
      'an unknown mother': first({ mother: good.nextId }),
      'an unknown other': first({ other: -1 }),
      'a way to nowhere': first({ destination: -1 }),
      'an animal without an age': first({ age: Number.NaN }),
      'a start in the future': first({ since: 301 }),
      'an animal that is frozen': first({ until: 1_000_000 }),
      'an animal that is too full': first({ food: 10_001 }),
      'an animal that never breeds': first({ breedsAt: 1_000_000 }),
    };
    for (const [what, change] of Object.entries(wrong)) {
      expect(isSound({ ...good, ...change }), what).toBe(false);
    }
    const terrain = cells(good.terrain, 0, Terrain.tree);
    expect(isSound({ ...good, terrain, plants: cells(good.plants, 0, 0) })).toBe(true);
  });
});

describe('settings', () => {
  it('change at once, within their limits', () => {
    const world = createWorld(makeSetup());
    applyAction(world, { kind: 'settings', settings: { ...DEFAULT_SETTINGS, growth: 150 } });
    expect(world.settings).toEqual({ ...DEFAULT_SETTINGS, growth: 150 });
    const settings = { ...DEFAULT_SETTINGS, growth: 9999, thirst: 1, breeding: 99.9, arrivals: -4 };
    applyAction(world, { kind: 'settings', settings });
    expect(world.settings).toEqual({
      ...DEFAULT_SETTINGS,
      growth: SETTINGS.growth.max,
      thirst: SETTINGS.thirst.min,
      breeding: 99,
      arrivals: 0,
    });
    expect(world.interventions).toHaveLength(2);
  });

  it('make a difference right away', () => {
    const grass = (growth: number) => {
      const world = createWorld(makeSetup({ animals: { rabbit: 0, deer: 0, fox: 0, wolf: 0 } }));
      applyAction(world, { kind: 'settings', settings: { ...DEFAULT_SETTINGS, growth } });
      for (let i = 0; i < 100; i++) stepWorld(world);
      return world.plants.reduce((sum, amount) => sum + amount, 0);
    };
    expect(grass(200)).toBeGreaterThan(grass(100));
    expect(grass(100)).toBeGreaterThan(grass(50));
  });
});
