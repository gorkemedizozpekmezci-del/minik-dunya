import { describe, expect, it } from 'vitest';
import { isAllowed, isPrivate, sourceOf } from './address.ts';
import { isKey, keyOf, readCommand } from './owner.ts';
import { slotsDue } from './points.ts';

describe('an address', () => {
  it('stands for a whole home', () => {
    expect(sourceOf('1.2.3.4')).toBe('1.2.3.4');
    expect(sourceOf(null)).toBe('unknown');
    const home = '2001:db8:0:1';
    for (const ip of [
      '2001:db8:0:1::5',
      '2001:0DB8:0000:0001:aaaa:bbbb:cccc:dddd',
      '2001:db8:0:1::',
    ]) {
      expect(sourceOf(ip)).toBe(home);
    }
    expect(sourceOf('2001:db8::1')).toBe('2001:db8:0:0');
    expect(sourceOf('::1')).toBe('0:0:0:0');
  });

  it('of a page is only right if it is exactly the same', () => {
    const allowed = 'https://a.example  http://localhost:5173';
    expect(isAllowed('https://a.example', allowed)).toBe(true);
    for (const origin of [
      'http://a.example',
      'https://a.example.b',
      'https://b.a.example',
      'null',
      '',
      null,
    ]) {
      expect(isAllowed(origin, allowed)).toBe(false);
    }
    expect(isAllowed('https://a.example', undefined)).toBe(false);
  });

  it('is private with https, or on the same computer', () => {
    const urls = [
      'https://a.example',
      'http://localhost:8787',
      'http://a.example',
      'http://localhost.a.example',
    ];
    expect(urls.map((url) => isPrivate(new URL(url)))).toEqual([true, true, false, false]);
  });
});

describe('the key of the owner', () => {
  it('has to be right up to the last letter', async () => {
    expect(await isKey('abcdef', 'abcdef')).toBe(true);
    for (const wrong of ['', 'abcdeg', 'abcde', 'abcdeff', 'Abcdef']) {
      expect(await isKey(wrong, 'abcdef')).toBe(false);
    }
  });

  it('is not right if only a part of what is compared is the same', async () => {
    // Among so many keys, there are some for each single byte.
    const keys = Array.from({ length: 3000 }, (_, index) => `key ${index}`);
    const right = await Promise.all(keys.map((key) => isKey(key, 'abcdef')));
    expect(right).not.toContain(true);
  });

  it('comes in a header', () => {
    expect(keyOf('Bearer abc')).toBe('abc');
    for (const wrong of [null, 'abc', 'Basic abc', 'Bearer a b', `Bearer ${'a'.repeat(201)}`]) {
      expect(keyOf(wrong)).toBe('');
    }
  });

  it('only opens a few commands', () => {
    expect(readCommand('{"command":"pause"}')).toEqual({ command: 'pause' });
    expect(readCommand('{"command":"back","time":5}')).toEqual({ command: 'back', time: 5 });
    for (const wrong of [
      '',
      '{',
      '{"command":"back"}',
      '{"command":"pause","more":1}',
      ' '.repeat(1001),
    ]) {
      expect(readCommand(wrong)).toBeNull();
    }
  });
});

describe('safe points', () => {
  it('are due once in an hour and once in a day', () => {
    const at = (day: number, hour: number, minute = 0) => Date.UTC(2027, 0, day, hour, minute);
    expect(slotsDue(at(1, 12), at(1, 12, 59))).toEqual([]);
    expect(slotsDue(at(1, 12, 59), at(1, 13))).toEqual([13]);
    expect(slotsDue(at(1, 23), at(2, 0))).toHaveLength(2);
    const days = Array.from(
      { length: 14 },
      (_, day) => slotsDue(at(day + 1, 23), at(day + 2, 0))[1],
    );
    expect(new Set(days).size).toBe(7);
    expect(days.slice(0, 7)).toEqual(days.slice(7));
  });
});
