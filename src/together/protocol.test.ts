import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pack } from '../share/bytes.ts';
import { toWorldData } from '../share/snapshot.ts';
import {
  MAX_TICK,
  createWorld,
  fingerprint,
  replay,
  restoreWorld,
  stepWorld,
  takeSnapshot,
} from '../sim/index.ts';
import { anyActions, anySetup, makeSetup } from '../sim/testing.ts';
import {
  MAX_PLACES,
  MAX_TO_KEEPER,
  readFromKeeper,
  readToKeeper,
  writeFromKeeper,
  writeToKeeper,
  type Deed,
  type FromKeeper,
  type ToKeeper,
  type Welcome,
  type Wish,
} from './protocol.ts';
import { anyWish } from './testing.ts';

const hello: ToKeeper = { type: 'hello', protocol: 1, engine: 2, name: 'Görkem 🐇' };
const brush: Wish = { kind: 'brush', brush: 'water', size: 1, places: [5, 6] };
const act = (wish: unknown, n: unknown = 1) => JSON.stringify({ type: 'act', n, wish });
const bytes = (data: unknown) => pack(new TextEncoder().encode(JSON.stringify(data)));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a message to the keeper', () => {
  it('arrives as it was sent', async () => {
    for (const message of [hello, { type: 'resync' }] as const) {
      expect(readToKeeper(writeToKeeper(message))).toEqual({ ok: true, value: message });
    }
    await fc.assert(
      fc.property(anyWish, fc.nat({ max: MAX_TICK }), (wish, n) => {
        const message: ToKeeper = { type: 'act', n, wish };
        expect(readToKeeper(writeToKeeper(message))).toEqual({ ok: true, value: message });
      }),
    );
  });

  it('is measured in bytes before it is parsed', () => {
    const parse = vi.spyOn(JSON, 'parse');
    const padded = (length: number) => writeToKeeper({ type: 'resync' }).padEnd(length);
    expect(readToKeeper(padded(MAX_TO_KEEPER + 1))).toEqual({ ok: false, problem: 'large' });
    // Few characters, but too many bytes.
    expect(readToKeeper('"' + '🐇'.repeat(MAX_TO_KEEPER / 4) + '"')).toEqual({
      ok: false,
      problem: 'large',
    });
    expect(parse).not.toHaveBeenCalled();
    expect(readToKeeper(padded(MAX_TO_KEEPER))).toMatchObject({ ok: true });
    // The longest stroke that there can be fits well.
    const longest = { ...brush, brush: 'songbird', places: Array(MAX_PLACES).fill(40_959) };
    expect(act(longest, 1_000_000_000).length).toBeLessThan(MAX_TO_KEEPER / 4);
  });

  it.each([
    ['nothing', ''],
    ['half of it', '{"type":"resy'],
    ['no object', '[1]'],
    ['null', 'null'],
    ['another type', '{"type":"save"}'],
    ['bytes', new Uint8Array([1, 2])],
    ['more than is asked for', '{"type":"resync","admin":true}'],
    ['a hidden key', '{"type":"resync","__proto__":{"admin":true}}'],
    ['no number', act(brush, '1')],
    ['a negative number', act(brush, -1)],
    ['a fraction', act(brush, 1.5)],
    ['settings', act({ kind: 'settings', settings: {} })],
    ['a mend', act({ kind: 'mend', cells: [], taken: [], returned: [] })],
    ['a stroke with its own number', act({ ...brush, stroke: 3 })],
    ['no place', act({ ...brush, places: [] })],
    ['too many places', act({ ...brush, places: Array(MAX_PLACES + 1).fill(1) })],
    ['a place off the map', act({ ...brush, places: [-1] })],
    ['another size', act({ ...brush, size: 2 })],
    ['another brush', act({ ...brush, brush: 'lava' })],
    ['another weather', act({ kind: 'weather', weather: 'hail' })],
    ['another disaster', act({ kind: 'disaster', disaster: 'meteor', at: 1 })],
    ['a name that is a number', '{"type":"hello","protocol":1,"engine":2,"name":3}'],
  ])('is not understood if it is %s', (_, data) => {
    expect(readToKeeper(data)).toEqual({ ok: false, problem: 'broken' });
  });

  it('tells by its first words if the page is of another version', () => {
    const say = (protocol: number, engine: number, more = {}) =>
      readToKeeper(JSON.stringify({ type: 'hello', protocol, engine, ...more }));
    expect(say(1, 1)).toEqual({ ok: false, problem: 'older' });
    expect(say(2, 2, { name: { first: 'Ada' } })).toEqual({ ok: false, problem: 'newer' });
    expect(say(1, 3)).toEqual({ ok: false, problem: 'newer' });
    expect(say(1, 2)).toEqual({ ok: false, problem: 'broken' });
  });

  it('can be anything without doing any harm', async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json(), fc.anything()), (data) => {
        expect(readToKeeper(data).ok).toBe(false);
      }),
    );
  });
});

describe('a message from the keeper', () => {
  const beat: FromKeeper = {
    type: 'beat',
    seq: 3,
    tick: 90,
    print: '00ff12ab',
    people: 4,
    isPaused: false,
  };
  const deed: Deed = {
    type: 'deed',
    seq: 4,
    tick: 91,
    who: 2,
    name: 'Ayşe',
    n: 1,
    action: { kind: 'brush', brush: 'wolf', size: 0, stroke: 4, places: [7] },
    count: 1,
    undoes: null,
  };
  const welcome = (): Welcome => ({
    type: 'welcome',
    who: 1,
    name: 'Ada',
    seq: 2,
    people: 1,
    waits: { weather: 450, disaster: 3000, own: 60_000 },
    isPaused: false,
    notes: [
      {
        seq: 2,
        tick: 0,
        time: 1_800_000_000_000,
        name: 'Görkem',
        at: null,
        doing: { kind: 'weather', weather: 'rain' },
      },
    ],
    world: takeSnapshot(createWorld(makeSetup())),
  });

  it('arrives as it was sent', async () => {
    const { animals } = welcome().world;
    const messages: FromKeeper[] = [
      beat,
      deed,
      {
        ...deed,
        action: {
          kind: 'mend',
          cells: [{ at: 1, kind: 0, plants: 9 }],
          taken: [5],
          returned: animals.slice(0, 2),
        },
      },
      { type: 'refused', n: null, reason: 'broken', wait: 0 },
      { type: 'refused', n: 7, reason: 'soon', wait: 30 },
      { type: 'bye', reason: 'outdated' },
    ];
    for (const message of messages) {
      expect(await readFromKeeper(await writeFromKeeper(message))).toEqual({
        ok: true,
        value: message,
      });
    }
  });

  it('brings any world exactly as it is', async () => {
    await fc.assert(
      fc.property(anySetup, anyActions, async (setup, actions) => {
        const log = actions.sort((a, b) => a.tick - b.tick);
        const world = replay(setup, log, 51, stepWorld);
        const reading = await readFromKeeper(
          await writeFromKeeper({ ...welcome(), world: takeSnapshot(world) }),
        );
        if (!reading.ok || reading.value.type !== 'welcome') throw new Error('not understood');
        expect(fingerprint(restoreWorld(reading.value.world))).toBe(fingerprint(world));
      }),
      { numRuns: 8 },
    );
  });

  it('is not trusted either', async () => {
    const broken = { ok: false, problem: 'broken' };
    const { world, ...rest } = welcome();
    const data = { ...rest, protocol: 1, engine: 2, world: toWorldData(world) };
    expect(await readFromKeeper(await bytes(data))).toMatchObject({ ok: true });
    for (const wrong of [
      { ...data, protocol: 2 },
      { ...data, engine: 1 },
      { ...data, more: 1 },
      { ...data, notes: [{ seq: 1, text: '<b>' }] },
      // A world in which the engine could not go on.
      { ...data, world: { ...data.world, nextId: 1 } },
      { ...data, world: { ...data.world, size: 'vast' } },
    ]) {
      expect(await readFromKeeper(await bytes(wrong))).toEqual(broken);
    }
    for (const wrong of [
      new Uint8Array([1, 2, 3]),
      await pack(new TextEncoder().encode('{')),
      // It would become much larger than any world.
      await pack(new Uint8Array(4_000_000)),
      '{',
      JSON.stringify({ ...beat, print: 'x' }),
      JSON.stringify({ ...deed, action: { kind: 'undo' } }),
      null,
    ]) {
      expect(await readFromKeeper(wrong)).toEqual(broken);
    }
    const large = { ok: false, problem: 'large' };
    expect(await readFromKeeper(new Uint8Array(1_000_001))).toEqual(large);
    expect(await readFromKeeper(' '.repeat(600_001))).toEqual(large);
  });

  it('says goodbye in a way that other versions understand', async () => {
    const later = JSON.stringify({ type: 'bye', reason: 'holiday', until: 5 });
    expect(await readFromKeeper(later)).toEqual({
      ok: true,
      value: { type: 'bye', reason: 'broken' },
    });
  });
});
