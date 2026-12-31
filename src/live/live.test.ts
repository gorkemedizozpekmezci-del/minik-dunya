import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACTIVITIES,
  DEFAULT_SETTINGS,
  SPECIES,
  TERRAIN_KINDS,
  Terrain,
  applyAction,
  countAnimals,
  createTerrain,
  createWorld,
  isAdult,
  fingerprint,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  DISASTERS,
  type World,
  type WorldSetup,
} from '../sim/index.ts';
import { animals, makeSetup } from '../sim/testing.ts';
import { advanceClock } from './clock.ts';
import {
  MAX_KINDS,
  PLANT_LEVELS,
  animalCount,
  canUndo,
  countSpecies,
  emptyView,
  findAnimal,
  frameLength,
  frameTick,
  frameWeather,
  lookOf,
  plantLevel,
  readAnimal,
  readChanges,
  readLook,
  writeFrame,
  frameDisaster,
} from './frame.ts';
import { WorldHost } from './host.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

const looksOf = (world: World) => Uint16Array.from(world.terrain, (_, cell) => lookOf(world, cell));
const startOf = (setup: WorldSetup): ToWorker => ({
  type: 'start',
  world: takeSnapshot(createWorld(setup)),
});
const newFrame = (world: World) => new Int32Array(frameLength(world));

describe('a frame', () => {
  it('has all that is shown of every animal, also when the array was used before', () => {
    const world = createWorld(makeSetup());
    const looks = looksOf(world);
    const frame = newFrame(world).fill(12345);
    const seen = new Set<string>();
    for (let i = 0; i < 900; i++) {
      stepWorld(world);
      writeFrame(frame, world, looks);
      expect(frameTick(frame)).toBe(world.tick);
      expect(animalCount(frame)).toBe(world.animals.length);
      expect(countSpecies(frame)).toEqual(countAnimals(world));
      if (i % 20 !== 0) continue;
      world.animals.forEach((animal, index) => {
        const view = readAnimal(frame, index, emptyView());
        const { mother, destination, breedsAt, huntEnds, huntsAt, ...shown } = animal;
        expect([mother, destination, breedsAt, huntEnds, huntsAt]).toHaveLength(5);
        expect(view).toEqual({ ...shown, adult: isAdult(animal) });
        expect(findAnimal(frame, animal.id)).toBe(index);
        seen.add(animal.activity);
      });
    }
    expect(findAnimal(frame, 0)).toBe(-1);
    expect(findAnimal(frame, world.nextId)).toBe(-1);
    expect(seen.size).toBeGreaterThan(8);
  });

  it('has room for every species, activity and kind of ground', () => {
    expect(SPECIES.length).toBeLessThanOrEqual(MAX_KINDS.species);
    expect(ACTIVITIES.length).toBeLessThanOrEqual(MAX_KINDS.activities);
    expect(TERRAIN_KINDS).toBeLessThanOrEqual(8);
    expect(PLANT_LEVELS).toBeLessThanOrEqual(8);

    // Every one of them comes back as it was.
    const world = createWorld(makeSetup({ animals: animals({ rabbit: 1, deer: 1, wolf: 1 }) }));
    const frame = newFrame(world);
    for (const activity of ACTIVITIES) {
      for (const facing of [1, -1] as const) {
        for (const age of [0, 5000]) {
          for (const animal of world.animals) Object.assign(animal, { activity, facing, age });
          writeFrame(frame, world, looksOf(world));
          world.animals.forEach((animal, index) => {
            const { species } = animal;
            const adult = age > 0;
            const view = readAnimal(frame, index, emptyView());
            expect(view).toMatchObject({ species, activity, facing, adult, age });
          });
        }
      }
    }
  });

  it('shows the ground, fire, weather and whether something can be undone', () => {
    const world = createWorld(makeSetup());
    const looks = looksOf(world);
    const frame = newFrame(world);
    writeFrame(frame, world, looks);
    expect([frame[2], frameWeather(frame), canUndo(frame)]).toEqual([0, 'clear', false]);
    for (const brush of ['tree', 'fire'] as const) {
      const places = [130];
      applyAction(world, { kind: 'brush', brush, size: 0, stroke: 1, places });
    }
    applyAction(world, { kind: 'weather', weather: 'drought' });
    writeFrame(frame, world, looks);
    expect([frameWeather(frame), canUndo(frame)]).toEqual(['drought', true]);
    const seen: unknown[] = [];
    readChanges(frame, (at, look) => seen.push({ at, ...readLook(look) }));
    expect(seen).toEqual([
      {
        at: 130,
        kind: Terrain.tree,
        level: 1,
        burning: true,
        flowers: false,
        flooded: false,
        cracks: 0,
      },
    ]);
  });

  it('shows disasters, and what they do to the ground', () => {
    const world = createWorld(makeSetup());
    const looks = looksOf(world);
    const frame = newFrame(world);
    writeFrame(frame, world, looks);
    expect(frameDisaster(frame)).toBeNull();
    for (const disaster of DISASTERS) {
      applyAction(world, { kind: 'disaster', disaster, at: 700 });
      const { tick } = world;
      let struck = -1;
      let flooded = 0;
      let cracks = 0;
      for (let i = 0; i < 100; i++) {
        const lightning = world.events.some(({ kind }) => kind === 'lightning');
        if (lightning) struck = world.tick;
        writeFrame(frame, world, looks);
        const view = frameDisaster(frame);
        // A quake is over by then.
        if (!world.disaster) expect(view).toBeNull();
        else expect(view).toMatchObject({ kind: disaster, since: tick, struck });
        readChanges(frame, (_, look) => {
          const now = readLook(look);
          if (now.flooded) flooded++;
          cracks = Math.max(cracks, now.cracks);
        });
        stepWorld(world);
      }
      expect(struck >= 0, disaster).toBe(disaster === 'storm');
      expect(flooded > 0, disaster).toBe(disaster === 'flood');
      if (disaster === 'quake') expect(cracks).toBe(3);
    }
  });

  it('tells which grass looks different now, and only that', () => {
    const world = createWorld(makeSetup());
    const looks = looksOf(world);
    const shown = looks.slice();
    const frame = newFrame(world);
    let changes = 0;
    for (let i = 0; i < 200; i++) {
      stepWorld(world);
      writeFrame(frame, world, looks);
      readChanges(frame, (at, look) => {
        expect(look).not.toBe(shown[at]);
        shown[at] = look;
        changes++;
      });
    }
    expect(shown).toEqual(looksOf(world));
    expect(changes).toBeGreaterThan(50);
    expect([plantLevel(0), plantLevel(100)]).toEqual([0, PLANT_LEVELS - 1]);
  });

  it('is large enough for a full world where all the grass changes', () => {
    const world = createWorld(
      makeSetup({ animals: animals({ rabbit: 600 }), settings: DEFAULT_SETTINGS }),
    );
    const looks = new Uint16Array(world.terrain.length).fill(99);
    const frame = newFrame(world);
    writeFrame(frame, world, looks);
    let changes = 0;
    readChanges(frame, () => changes++);
    expect(changes).toBe(world.terrain.length);
  });
});

describe('the clock', () => {
  it('runs evenly when the ticks come a bit early or late', () => {
    let shown = 0;
    let largest = 0;
    for (let image = 1; image <= 600; image++) {
      const seconds = image / 60;
      const late = Math.sin(Math.floor(seconds * 10)) * 0.15;
      const tick = Math.max(0, Math.floor(seconds * 10 + late));
      const next = advanceClock(shown, tick, 1 / 60, 1);
      expect(next).toBeGreaterThanOrEqual(shown);
      expect(Math.floor(next)).toBe(tick);
      if (image > 60) largest = Math.max(largest, next - shown);
      shown = next;
    }
    // Without jumps, an image is a sixth of a tick.
    expect(largest).toBeLessThan(0.4);
  });

  it('waits for a tick that does not come, and stands still in a pause', () => {
    let shown = 3;
    for (let i = 0; i < 100; i++) shown = advanceClock(shown, 3, 0.1, 5);
    expect(shown).toBeLessThan(4);
    expect(advanceClock(3.4, 3, 0.1, 0)).toBe(3.4);
    expect(advanceClock(3.4, 4, 0.1, 0)).toBe(4);
  });
});

describe('the host of a world', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const start = () => {
    const sent: FromWorker[] = [];
    const host = new WorldHost((message) => sent.push(message));
    const frames = () => sent.filter((message) => message.type === 'frame');
    return { host, sent, frames, ticks: () => frames().map(({ frame }) => frameTick(frame)) };
  };
  const setup = makeSetup();
  const largeSetup = makeSetup({
    size: 'large',
    terrain: createTerrain('large', () => Terrain.meadow),
  });

  it('sends the map and the start first, and then nothing until it is told to run', () => {
    const { host, sent, ticks } = start();
    host.receive(startOf(setup));
    expect(sent.map(({ type }) => type)).toEqual(['world', 'frame']);
    vi.advanceTimersByTime(5000);
    expect(ticks()).toEqual([0]);
  });

  it('keeps to the speed, and stands still in a pause', () => {
    const { host, ticks } = start();
    host.receive(startOf(setup));
    host.receive({ type: 'speed', speed: 1 });
    vi.advanceTimersByTime(1000);
    expect(ticks().at(-1)).toBe(10);
    host.receive({ type: 'speed', speed: 5 });
    vi.advanceTimersByTime(1000);
    expect(ticks().at(-1)).toBe(60);
    host.receive({ type: 'step' });
    expect(ticks().at(-1)).toBe(60);
    host.receive({ type: 'speed', speed: 0 });
    vi.advanceTimersByTime(1000);
    expect(ticks().at(-1)).toBe(60);
    host.receive({ type: 'step' });
    expect(ticks().at(-1)).toBe(61);
  });

  it('starts another world with a clean clock, and only one', () => {
    const { host, ticks } = start();
    host.receive(startOf(setup));
    host.receive({ type: 'speed', speed: 1 });
    vi.advanceTimersByTime(1050);
    host.receive(startOf(largeSetup));
    const before = ticks().length;
    vi.advanceTimersByTime(1000);
    expect(ticks().slice(before)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('uses an array again, but never one of a smaller world', () => {
    const { host, frames } = start();
    host.receive(startOf(setup));
    const small = frames()[0]?.frame as Int32Array<ArrayBuffer>;
    host.receive({ type: 'recycle', frame: small });
    host.receive({ type: 'step' });
    expect(frames().at(-1)?.frame).toBe(small);

    host.receive(startOf(largeSetup));
    // This one was still on its way when the other world started.
    host.receive({ type: 'recycle', frame: small });
    host.receive({ type: 'step' });
    expect(frames().at(-1)?.frame).not.toBe(small);
    expect(frames().at(-1)?.frame).toHaveLength(frameLength(createWorld(largeSetup)));
  });

  it('does what the user wants at once, also in a pause', () => {
    const { host, sent, frames, ticks } = start();
    host.receive(startOf(setup));
    host.receive({ type: 'act', action: { kind: 'weather', weather: 'rain' } });
    expect(frames().at(-1)?.events).toEqual([
      { kind: 'weather', weather: 'rain', before: 'clear' },
    ]);
    host.receive({
      type: 'act',
      action: { kind: 'brush', brush: 'rock', size: 1, stroke: 1, places: [200] },
    });
    expect(ticks()).toEqual([0, 0, 0]);
    expect(frames().at(-1)?.frame[2]).toBe(9);
    // The screen has to know it before the next tick.
    expect(sent).toHaveLength(4);
  });

  it('ignores what comes before any world', () => {
    const { host, sent } = start();
    host.receive({ type: 'act', action: { kind: 'undo' } });
    host.receive({ type: 'recycle', frame: new Int32Array(3) });
    host.receive({ type: 'step' });
    host.receive({ type: 'speed', speed: 5 });
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([]);
  });

  it('gives away a snapshot from which another one goes on in the same way', () => {
    const [first, second] = [start(), start()];
    first.host.receive(startOf(setup));
    first.host.receive({ type: 'speed', speed: 1 });
    vi.advanceTimersByTime(2000);
    first.host.receive({ type: 'speed', speed: 0 });
    first.host.receive({ type: 'save' });
    const saved = first.sent.at(-1);
    if (saved?.type !== 'saved') throw new Error('It was not saved');
    expect(saved.world.tick).toBe(first.ticks().at(-1));

    second.host.receive({ type: 'start', world: saved.world });
    expect(second.ticks()).toEqual([saved.world.tick]);
    const codes = [first, second].map(({ host, sent }) => {
      for (let i = 0; i < 50; i++) host.receive({ type: 'step' });
      host.receive({ type: 'save' });
      const last = sent.at(-1);
      return last?.type === 'saved' ? fingerprint(restoreWorld(last.world)) : '';
    });
    expect(codes[0]).toBe(codes[1]);
    // Before there is a world, there is nothing to give away.
    const third = start();
    third.host.receive({ type: 'save' });
    expect(third.sent).toEqual([]);
  });
});
