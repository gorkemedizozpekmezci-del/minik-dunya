import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Chronicle } from '../live/chronicle.ts';
import { record } from '../live/history.ts';
import {
  ENGINE_VERSION,
  WORLD_SIZES,
  countAnimals,
  createTerrain,
  fingerprint,
  replay,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type Intervention,
  type WorldSetup,
  type WorldSize,
} from '../sim/index.ts';
import { animals, anyActions, anySetup, makeSetup } from '../sim/testing.ts';
import { WORLD_IDS, readyWorld } from '../worlds/index.ts';
import { decodeBytes, encodeBytes, pack, unpack } from './bytes.ts';
import { readLink, writeLink } from './link.ts';
import {
  MAX_FILE,
  MAX_NAMES,
  newSave,
  readFile,
  readSave,
  toSaveData,
  type Save,
  type SaveData,
} from './save.ts';
import { cleanName } from './text.ts';

const broken = { ok: false, problem: 'broken' };
const newer = { ok: false, problem: 'newer' };

/** A world that has been running for a while. */
function play(setup: WorldSetup, log: Intervention[], ticks: number): Save {
  const save = newSave('Test', setup);
  const chronicle = new Chronicle(save.chronicle);
  let { history } = save;
  const world = replay(setup, log, ticks, (moving) => {
    stepWorld(moving);
    const counts = countAnimals(moving);
    chronicle.add(moving.tick, moving.events, counts, 1);
    history = record(history, moving.tick, counts);
  });
  const names = new Map([[1, 'Şeker']]);
  return { ...save, names, world: takeSnapshot(world), chronicle: chronicle.save(), history };
}

describe('bytes', () => {
  it('come back from their code, and from being packed', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), async (bytes) => {
        const code = encodeBytes(bytes);
        expect(code).toMatch(/^[\w-]*$/);
        expect(decodeBytes(code)).toEqual(Uint8Array.from(bytes));
        const packed = Uint8Array.from(await pack(bytes));
        expect(await unpack(packed, bytes.length)).toEqual(Uint8Array.from(bytes));
        if (bytes.length > 0) expect(await unpack(packed, bytes.length - 1)).toBeNull();
      }),
    );
  });

  it('are not read from nonsense', async () => {
    expect(decodeBytes('A')).toBeNull();
    expect(decodeBytes('AB=')).toBeNull();
    expect(decodeBytes('ABçD')).toBeNull();
    expect(await unpack(new Uint8Array([255, 255, 255]), 100)).toBeNull();
  });
});

describe('a name', () => {
  it('is a short line of visible text', () => {
    expect(cleanName('  Pamuk \n\t Şeker  ', 20)).toBe('Pamuk Şeker');
    expect(cleanName('a\u0000b\u202Ec\u200Bd\uFEFFe\u2028f', 20)).toBe('abcd e f');
    expect(cleanName('👩‍🌾 Ayşe', 20)).toBe('👩‍🌾 Ayşe');
    expect(cleanName('😀'.repeat(50), 20)).toBe('😀'.repeat(20));
    expect(cleanName('1234 678', 5)).toBe('1234');
    expect(cleanName('<b>x</b>', 20)).toBe('<b>x</b>');
    expect(cleanName('\u0007 \u200B\u200D', 20)).toBe('');
    expect(cleanName('a \u200B b', 20)).toBe('a b');
  });

  it('never gets longer, and stays the same when it is cleaned again', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 80 }), (text) => {
        const name = cleanName(text, 20);
        expect(Array.from(name).length).toBeLessThanOrEqual(20);
        expect(name).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/u);
        expect(cleanName(name, 20)).toBe(name);
      }),
    );
  });
});

describe('a link', () => {
  it('starts the same world elsewhere', async () => {
    await fc.assert(
      fc.property(anySetup, async (setup) => {
        const link = await writeLink(setup);
        expect(link).toMatch(/^#world=[\w.-]+\d$/);
        expect(await readLink(link)).toEqual({ ok: true, value: { setup, old: false } });
      }),
      { numRuns: 50 },
    );
  });

  it('is short enough for every map', async () => {
    for (const id of WORLD_IDS) {
      const setup = readyWorld(id, 2 ** 32 - 1);
      const link = await writeLink(setup);
      expect(link.length).toBeLessThan(120);
      expect(await readLink(link)).toEqual({ ok: true, value: { setup, old: false } });
      // No other map can have a code that is as short as a name.
      expect((await writeLink(makeSetup())).split('.')[1]?.length).toBeGreaterThan(id.length);
      setup.terrain[0] = setup.terrain[0] === 0 ? 1 : 0;
      const changed = await readLink(await writeLink(setup));
      expect(changed).toEqual({ ok: true, value: { setup, old: false } });
    }
    let random = 1;
    const terrain = createTerrain('giant', () => {
      random = (random * 48_271) % 2_147_483_647;
      return random % 7;
    });
    const link = await writeLink(makeSetup({ size: 'giant', terrain }));
    expect(await readLink(link)).toMatchObject({ ok: true });
  });

  it('is rejected if anything about it is wrong', async () => {
    const link = await writeLink(makeSetup());
    const change = (index: number, value: string) => {
      const parts = link.slice('#world='.length).split('.');
      parts[index] = value;
      return `#world=${parts.join('.')}`;
    };
    const map = async (bytes: Uint8Array) => encodeBytes(await pack(bytes));
    for (const wrong of [
      '#world=',
      '#world=1',
      `${link}.1`,
      change(0, 'x'),
      change(1, ''),
      change(1, '!'),
      change(1, 'AAAA'),
      change(1, await map(new Uint8Array(10))),
      change(1, await map(new Uint8Array(2560).fill(8))),
      // A bomb: little that becomes a lot.
      change(1, await map(new Uint8Array(5_000_000))),
      change(2, '0'),
      change(3, 'huge'),
      // A name of a map that has another size, and a name in a link of version 1.
      change(1, 'forest'),
      '#world=1.forest.1.medium.1.100-100-100-100-100-1.1-1-1-1',
      change(3, 'medium'),
      change(3, 'constructor'),
      change(4, '4294967296'),
      change(4, '1e3'),
      change(4, '-1'),
      change(4, ''),
      change(5, '100-100-100-100-100'),
      // Without disasters, as it was once.
      change(5, '100-100-100-100-100-1'),
      change(5, '100-100-100-100-100-1-1-1'),
      change(5, '100-100-100-100-100-1-2'),
      change(5, '100-100-100-100-201-1-1'),
      change(6, '1201-0-0-0'),
      change(6, '1-1-1'),
    ]) {
      expect(await readLink(wrong), wrong.slice(0, 60)).toEqual(broken);
    }
    expect(await readLink(change(0, '4'))).toEqual(newer);
    expect(await readLink(change(2, String(ENGINE_VERSION + 1)))).toEqual(newer);
    expect(await readLink(change(1, 'A'.repeat(25_000)))).toEqual({ ok: false, problem: 'large' });
    expect(await readLink('')).toBeNull();
    expect(await readLink('#main')).toBeNull();
  });
});

describe('a saved world', () => {
  it('comes back as it was, also through a file', async () => {
    await fc.assert(
      fc.property(anySetup, anyActions, (setup, actions) => {
        const save = play(
          setup,
          actions.sort((a, b) => a.tick - b.tick),
          120,
        );
        const reading = readFile(JSON.stringify(toSaveData(save)));
        expect(reading).toEqual({ ok: true, value: save });
        if (!reading.ok) return;
        const [world, copy] = [restoreWorld(save.world), restoreWorld(reading.value.world)];
        for (let i = 0; i < 20; i++) [world, copy].forEach(stepWorld);
        expect(fingerprint(copy)).toBe(fingerprint(world));
      }),
      { numRuns: 40 },
    );
  });

  it('is far smaller than the limit, even when it is full', () => {
    const size: WorldSize = 'giant';
    const setup = makeSetup({
      size,
      terrain: createTerrain(size),
      animals: animals({ rabbit: 1200 }),
    });
    const save = play(setup, [], 1);
    const names = new Map(Array.from({ length: MAX_NAMES }, (_, i) => [i + 1, '😀'.repeat(20)]));
    const entry = {
      tick: 1,
      at: WORLD_SIZES[size].width,
      note: { kind: 'died', id: 1, cause: 'hunger' },
    } as const;
    const entries = new Array<typeof entry>(100).fill(entry);
    const data = toSaveData({ ...save, names, chronicle: { ...save.chronicle, entries } });
    expect(readSave(data).ok).toBe(true);
    expect(JSON.stringify(data).length).toBeLessThan(MAX_FILE / 2);
  });

  it('is rejected if anything about it is wrong', () => {
    const data = toSaveData(play(makeSetup(), [], 120));
    expect(readSave(data).ok).toBe(true);
    const [animal] = data.world.animals;
    const newest = data.world.animals.at(-1);
    if (!animal || !newest) throw new Error('Nobody is there');
    const world = (changes: object): Partial<SaveData> => ({
      world: { ...data.world, ...changes },
    });
    const first = (changes: object) =>
      world({ animals: [{ ...animal, ...changes }, ...data.world.animals.slice(1)] });
    const last = (changes: object) =>
      world({ animals: [...data.world.animals.slice(0, -1), { ...newest, ...changes }] });
    // Families that can be.
    for (const change of [
      first({ young: 3, shade: 4, pattern: 2, build: 0 }),
      last({ mother: 1, generation: 2 }),
    ]) {
      expect(readSave({ ...data, ...change }).ok).toBe(true);
    }
    const entry = { tick: 5, at: 5, note: { kind: 'fire' } };
    const chronicle = (changes: object) => ({ chronicle: { ...data.chronicle, ...changes } });
    const storm = {
      kind: 'storm',
      at: 5,
      since: 100,
      until: 700,
      mark: 5,
      marked: 100,
      passed: 0,
      count: 0,
    };
    expect(readSave({ ...data, ...world({ disaster: storm }) }).ok).toBe(true);
    const wrong: object[] = [
      { format: 'kalem' },
      { version: 0 },
      // Version 1 had no engine of version 2.
      { version: 1 },
      { version: '1' },
      // And version 2 has none of version 1.
      { engine: 1 },
      { engine: 1.5 },
      { extra: 1 },
      { name: 5 },
      { name: 'x'.repeat(1001) },
      { name: undefined },
      { start: { ...data.start, terrain: 'AAAA' } },
      { start: { ...data.start, terrain: encodeBytes(new Uint8Array(2560).fill(8)) } },
      { start: { ...data.start, animals: { rabbit: 1 } } },
      { names: [[1]] },
      { names: [[-1, 'x']] },
      { names: Array.from({ length: MAX_NAMES + 1 }, (_, i) => [i, 'x']) },
      world({ seed: -1 }),
      world({ size: 'medium' }),
      world({ gravity: 1 }),
      world({ settings: { ...data.world.settings, growth: 201 } }),
      world({ settings: { growth: 100 } }),
      world({ tick: 1 }),
      world({ terrain: '?' }),
      world({ terrain: 'A'.repeat(60_000) }),
      world({ weather: 'hail' }),
      world({ windDirection: 8 }),
      world({ windStrength: -1 }),
      world({ moisture: 1001 }),
      world({ snow: 0.5 }),
      world({ ice: encodeBytes(new Uint8Array(2560).fill(1)) }),
      world({ ice: undefined }),
      world({ blaze: { at: 1, burnt: 1 } }),
      world({ disaster: undefined }),
      world({ disaster: { ...storm, kind: 'comet' } }),
      world({ disaster: { ...storm, at: 2560 } }),
      world({ disaster: { ...storm, count: undefined } }),
      world({ disaster: { ...storm, until: 5_000_000 } }),
      world({ quietUntil: -1 }),
      world({ flood: encodeBytes(new Uint8Array(2560).fill(1)) }),
      world({ cracks: encodeBytes(new Uint8Array(2560).fill(101)) }),
      first({ species: 'dragon' }),
      first({ activity: 'fly' }),
      first({ facing: 0 }),
      first({ food: Number.NaN }),
      first({ at: 99_999 }),
      first({ id: 5000 }),
      first({ wings: 2 }),
      first({ shade: 5 }),
      first({ pattern: -1 }),
      first({ build: 0.5 }),
      first({ build: undefined }),
      // A family that cannot be: too old for this world, or without a beginning.
      first({ mother: 0, generation: 2 }),
      first({ mother: 0, generation: 0 }),
      first({ mother: animal.id }),
      first({ young: 5000 }),
      last({ mother: 1, generation: 1 }),
      last({ mother: 1, generation: 3 }),
      last({ young: 1 }),
      world({ dug: undefined }),
      world({ dug: encodeBytes(new Uint8Array(2560).fill(101)) }),
      world({ dug: encodeBytes(new Uint8Array(100)) }),
      chronicle({ entries: [{ ...entry, tick: 121 }] }),
      chronicle({ entries: [{ ...entry, at: 2560 }] }),
      chronicle({ entries: [{ ...entry, note: { kind: 'party' } }] }),
      chronicle({ entries: [{ ...entry, note: { kind: 'disaster', disaster: 'comet' } }] }),
      chronicle({ entries: [{ ...entry, note: { kind: 'season', season: 'monsoon' } }] }),
      chronicle({ entries: [{ ...entry, note: { kind: 'fire', html: '<b>' } }] }),
      chronicle({ entries: new Array(101).fill(entry) }),
      { history: { ...data.history, interval: 0 } },
      { history: { ...data.history, interval: 100 } },
      { history: { ...data.history, counts: { ...data.history.counts, fox: [1] } } },
    ];
    for (const change of wrong) {
      expect(readSave({ ...data, ...change }), JSON.stringify(change).slice(0, 80)).toEqual(broken);
    }
    // Something from later is not broken, even if it looks different.
    expect(readSave({ ...data, version: 4, extra: 1 })).toEqual(newer);
    expect(readSave({ ...data, engine: ENGINE_VERSION + 1 })).toEqual(newer);
  });

  it('gets clean names, whatever the file says', () => {
    const data = toSaveData(play(makeSetup(), [], 1));
    const reading = readSave({
      ...data,
      name: `\u202E${'a'.repeat(100)}`,
      names: [
        [1, ' \u0000Bal\n'],
        [2, '\u200B'],
      ],
    });
    expect(reading).toMatchObject({
      ok: true,
      value: { name: 'a'.repeat(40), names: new Map([[1, 'Bal']]) },
    });
  });

  it('can be any nonsense without a crash', async () => {
    expect(readFile('{')).toEqual(broken);
    expect(readFile('')).toEqual(broken);
    expect(readFile('['.repeat(100_000))).toEqual(broken);
    expect(readFile(' '.repeat(MAX_FILE + 1))).toEqual({ ok: false, problem: 'large' });
    await fc.assert(
      fc.property(fc.anything(), (data) => {
        expect(readSave(data)).toEqual(broken);
      }),
    );
    const data = toSaveData(play(makeSetup(), [], 1));
    await fc.assert(
      fc.property(
        fc.constantFrom(...(Object.keys(data) as (keyof SaveData)[]), 'world' as const),
        fc.anything(),
        (key, value) => {
          expect(() => readSave({ ...data, [key]: value })).not.toThrow();
        },
      ),
    );
  });
});
