import { describe, expect, it } from 'vitest';
import { createWorld, fingerprint, restoreWorld, takeSnapshot } from '../sim/index.ts';
import { makeSetup } from '../sim/testing.ts';
import { pack } from '../share/bytes.ts';
import { Bucket } from './bucket.ts';
import { Budget, noUsage } from './budget.ts';
import { Gate } from './gate.ts';
import { newKept, readKept, writeKept } from './kept.ts';
import { MAX_NOTES } from './limits.ts';
import { isRude, playerName } from './names.ts';
import { addDeed, type VisitorNote } from './notes.ts';
import type { SharedAction } from './protocol.ts';

const MINUTE = 60_000;

describe('an allowance', () => {
  it('fills up slowly, and never above its size', () => {
    const bucket = new Bucket({ most: 2, pause: 1000 }, 0);
    expect([0, 0, 0, 500, 1000, 1000].map((now) => bucket.take(now))).toEqual([
      true,
      true,
      false,
      false,
      true,
      false,
    ]);
    expect(bucket.wait(1250)).toBe(750);
    expect([90_000, 90_000, 90_000].map((now) => bucket.take(now))).toEqual([true, true, false]);
  });

  it('is not lost when the clock is set back', () => {
    const bucket = new Bucket({ most: 1, pause: 1000 }, 50_000);
    bucket.take(50_000);
    expect(bucket.take(10_000)).toBe(false);
    expect(bucket.take(11_000)).toBe(true);
  });
});

describe('the gate', () => {
  it('keeps out an address longer each time, and forgets it in the end', () => {
    const gate = new Gate();
    const bans = Array.from({ length: 6 }, (_, i) => {
      const now = i * 15 * MINUTE;
      gate.ban('home', now);
      let wait = 0;
      while (gate.enter('home', now + wait) === 'flood') wait += MINUTE / 2;
      gate.leave('home');
      return wait / MINUTE;
    });
    expect(bans).toEqual([1, 2, 4, 8, 10, 10]);
    expect(gate.size).toBe(1);
    gate.enter('elsewhere', 24 * 60 * MINUTE);
    expect(gate.size).toBe(1);
    gate.leave('nowhere');
    expect(gate.disasterWait('elsewhere', 0)).toBe(0);
  });

  it('does not let anybody connect again and again', () => {
    const gate = new Gate();
    const tries = Array.from({ length: 12 }, () => {
      const reason = gate.enter('home', 0);
      if (!reason) gate.leave('home');
      return reason;
    });
    expect(tries.filter((reason) => reason === null)).toHaveLength(10);
    expect(tries.at(-1)).toBe('flood');
  });
});

describe('the name of a visitor', () => {
  it('is never one that someone else has', () => {
    const name = (text: string, ...taken: string[]) => playerName(text, taken);
    expect(name(' Ayşe ')).toEqual({ ok: true, name: 'Ayşe' });
    expect(name('Ayse', 'Ayşe', 'Ayşe 2')).toEqual({ ok: true, name: 'Ayse 3' });
    expect(name('İrem', 'irem')).toEqual({ ok: true, name: 'İrem 2' });
    const long = 'Abdurrahmangazioglu1';
    expect(name(long, long)).toEqual({
      ok: true,
      name: 'Abdurrahmangazioglu 2'.slice(0, 18) + ' 2',
    });
    expect(name('\u200B')).toEqual({ ok: false, reason: 'name' });
    expect(name('S1kt1r')).toEqual({ ok: false, reason: 'rude' });
  });

  it('does not grow out of its line', () => {
    const tower = playerName('Z' + '\u0301'.repeat(50) + 'oe', []);
    expect(tower.ok && tower.name.normalize('NFD')).toBe('Z\u0301\u0301oe');
    expect(playerName('Nguyễn', [])).toEqual({ ok: true, name: 'Nguyễn' });
  });

  it.each([
    'fuck',
    'FuCk you',
    'f.u.c.k',
    'fuuuuck',
    'F U C K',
    'orospu',
    '0r0spu',
    'AMK',
    'göt',
    'Piç kurusu',
    'amına',
  ])('is not shown if it is rude: %s', (name) => {
    expect(isRude(name)).toBe(true);
  });

  it.each([
    'Klasik Müzik',
    'Nigeria',
    'I am Bob',
    'Got it',
    'Pic Nic',
    'Götürür',
    'Amasya',
    'Bit Chan',
    'Hakan',
    'Essex',
    'Şikago',
    'Görkem',
    '木村',
    'Ada 2',
    '',
  ])('can be a good one that only looks like it: %s', (name) => {
    expect(isRude(name)).toBe(false);
  });
});

describe('the notes about visitors', () => {
  const add = (notes: readonly VisitorNote[], action: SharedAction, seq = 1) =>
    addDeed(notes, { seq, tick: 5, name: 'Ada', action, count: 0, undoes: null }, 9);

  it('tell where something was, but not if it was everywhere', () => {
    const where = (action: SharedAction) => add([], action)[0]?.at;
    const brush = { kind: 'brush', brush: 'tree', size: 0, stroke: 1 } as const;
    expect(where({ ...brush, places: [4, 5, 6] })).toBe(5);
    expect(where({ ...brush, places: [] })).toBeNull();
    expect(where({ kind: 'disaster', disaster: 'tornado', at: 7 })).toBe(7);
    expect(where({ kind: 'disaster', disaster: 'flood', at: 7 })).toBeNull();
    expect(where({ kind: 'calm' })).toBeNull();
    expect(where({ kind: 'weather', weather: 'snow' })).toBeNull();
  });

  it('are only the last ones', () => {
    let notes: VisitorNote[] = [];
    for (let seq = 1; seq <= MAX_NOTES + 5; seq++) notes = add(notes, { kind: 'calm' }, seq);
    expect(notes).toHaveLength(MAX_NOTES);
    expect(notes[0]?.seq).toBe(6);
  });
});

describe('the budget of a day', () => {
  const day = 86_400_000;

  it('warns before anything is used up, and begins again at midnight in Greenwich', () => {
    const now = 20_000 * day + 5;
    const budget = new Budget(noUsage(now));
    budget.add(now, { requests: 1000, messages: 20, rows: 10 });
    expect(budget.percent(now)).toBeCloseTo(1.001);
    expect(budget.level(now)).toBe('open');
    budget.add(now, { rows: 85_000 });
    expect(budget.level(now)).toBe('watch');
    budget.add(now, { seconds: 97_000 });
    expect(budget.level(now)).toBe('closed');
    expect(new Budget(budget.save()).level(now)).toBe('closed');
    expect(budget.level(now + day)).toBe('open');
    budget.add(now + day, { requests: 1 });
    expect(budget.save()).toEqual({ day: 20_001, requests: 1, rows: 0, seconds: 0 });
  });
});

describe('the data of a kept world', () => {
  it('comes back as it was, and nothing else does', async () => {
    const world = takeSnapshot(createWorld(makeSetup()));
    const kept = { ...newKept(world), seq: 7, nextDisaster: 3000, isPaused: true };
    const data = await writeKept(kept);
    const back = await readKept(data);
    expect(back && { ...back, world: 0 }).toEqual({ ...kept, world: 0 });
    expect(back && fingerprint(restoreWorld(back.world))).toBe(fingerprint(restoreWorld(world)));
    const text = (value: unknown) => pack(new TextEncoder().encode(JSON.stringify(value)));
    for (const wrong of [
      new Uint8Array([1, 2, 3]),
      data.slice(0, 500),
      await text({ seq: 7 }),
      await pack(new TextEncoder().encode('{')),
      await writeKept({ ...kept, world: { ...world, nextId: 1 } }),
    ]) {
      expect(await readKept(wrong)).toBeNull();
    }
  });
});
