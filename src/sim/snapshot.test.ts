import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  MAX_TICK,
  SETTINGS,
  Terrain,
  WORLD_SIZES,
  applyAction,
  createTerrain,
  createWorld,
  fingerprint,
  isSound,
  replay,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type Animal,
  type Disaster,
  type Snapshot,
  type WorldSize,
} from './index.ts';
import { animals, anyActions, anySetup, at, findFaults, makeSetup } from './testing.ts';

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

  it('keeps the size of its world, also if another one is just as wide', () => {
    for (const size of Object.keys(WORLD_SIZES) as WorldSize[]) {
      const terrain = createTerrain(size, () => Terrain.meadow);
      const snapshot = takeSnapshot(createWorld(makeSetup({ size, terrain })));
      expect(snapshot.size).toBe(size);
      const { capacity, call } = WORLD_SIZES[size];
      expect(restoreWorld(snapshot)).toMatchObject({ size, capacity, call });
    }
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
    const storm: Disaster = {
      kind: 'storm',
      at: 0,
      since: 290,
      until: 890,
      mark: 0,
      marked: 290,
      passed: 0,
      count: 0,
    };
    const flood: Disaster = { ...storm, kind: 'flood', until: 1190 };
    expect(isSound({ ...good, disaster: storm, cracks: cells(good.cracks, 0, 100) })).toBe(true);
    expect(isSound({ ...good, disaster: flood, flood: cells(good.flood, 0, 1) })).toBe(true);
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
      'wind from nowhere': { windDirection: 8 },
      'too much wind': { windStrength: 4 },
      'more than wet': { moisture: 1001 },
      'less than no snow': { snow: -1 },
      'ice on the land': { ice: cells(good.ice, 0, 1) },
      'ice that is too thick': { ice: cells(good.ice, pond, 2) },
      'an animal on ice without a way to the land': {
        ice: cells(good.ice, at(31, 19), 1),
        ...first({ at: at(31, 19), from: at(31, 19) }),
      },
      'unknown ground': { terrain: cells(good.terrain, 0, 8) },
      'too much grass': { plants: cells(good.plants, 0, 101) },
      'too much in the water': { plants: cells(good.plants, pond, 101) },
      'grass on a rock': { terrain: cells(good.terrain, 0, Terrain.rock) },
      'embers without a fire': { embers: cells(good.embers, 0, 1) },
      'burning water': { fire: cells(good.fire, pond, 5), blaze: { at: 0, burnt: 1 } },
      'a fire that nobody knows': { fire: cells(good.fire, 0, 5) },
      'a fire that is not there': { blaze: { at: 0, burnt: 1 } },
      'a fire from outside': { fire: cells(good.fire, 0, 5), blaze: { at: -1, burnt: 1 } },
      'a disaster outside': { disaster: { ...storm, at: good.terrain.length } },
      'a disaster from the future': { disaster: { ...storm, since: 301 } },
      'a disaster without an end': { disaster: { ...storm, until: 1_000_000 } },
      'a flood without a disaster': { flood: cells(good.flood, 0, 1) },
      'a flood on the water': { disaster: flood, flood: cells(good.flood, pond, 1) },
      'a flood that is too deep': { disaster: flood, flood: cells(good.flood, 0, 2) },
      'a crack in the water': { cracks: cells(good.cracks, pond, 1) },
      'a crack that is too deep': { cracks: cells(good.cracks, 0, 101) },
      'a crowd': { animals: new Array<Animal>(601).fill(good.animals[0] as Animal) },
      'the same animal twice': { animals: [good.animals[0], good.animals[0]] as Animal[] },
      'a hole in the water': { dug: cells(good.dug, pond, 1) },
      'a hole that is too deep': { dug: cells(good.dug, 0, 101) },
      'no holes at all': { dug: good.dug.slice(1) },
      'a mother from the future': first({ mother: good.nextId }),
      'a family without a beginning': first({ mother: 0, generation: 2 }),
      'more young than there are animals': first({ young: good.nextId }),
      'fur of no color': first({ shade: 5 }),
      'an animal from the future': first({ id: good.nextId }),
      'an animal in the water': first({ at: pond, from: pond }),
      'a fish on the land': first({ species: 'fish' }),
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
      const world = createWorld(makeSetup({ animals: animals({}) }));
      applyAction(world, { kind: 'settings', settings: { ...DEFAULT_SETTINGS, growth } });
      for (let i = 0; i < 100; i++) stepWorld(world);
      return world.plants.reduce((sum, amount) => sum + amount, 0);
    };
    expect(grass(200)).toBeGreaterThan(grass(100));
    expect(grass(100)).toBeGreaterThan(grass(50));
  });
});
