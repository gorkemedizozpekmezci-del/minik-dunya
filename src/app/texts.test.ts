import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/index.ts';
import type { Doing, VisitorNote } from '../together/notes.ts';
import { refusalText, visitorText, waitText } from './texts.ts';

const [tr, en] = [createI18n('tr').t, createI18n('en').t];
const note = (name: string, doing: Doing): VisitorNote => ({
  ...{ seq: 1, tick: 0, time: 0, at: null },
  name,
  doing,
});

describe('a note about a visitor', () => {
  it('reads well in both languages, also when the name was forgotten', () => {
    const water = { kind: 'brush', brush: 'water', count: 12 } as const;
    expect(visitorText(tr, note('Ada', water))).toBe('Ada su ekledi.');
    expect(visitorText(tr, note('', water))).toBe('Bir ziyaretçi su ekledi.');
    expect(visitorText(en, note('', water))).toBe('A visitor added water.');
    const quake = { kind: 'disaster', disaster: 'quake' } as const;
    expect(visitorText(tr, note('', quake))).toBe('Bir ziyaretçi deprem başlattı.');
    expect(visitorText(en, note('Ada', quake))).toBe('Ada called an earthquake.');
  });

  it('counts animals', () => {
    const foxes = (count: number) => note('Ada', { kind: 'brush', brush: 'fox', count });
    expect(visitorText(en, foxes(1))).toBe('Ada brought 1 fox.');
    expect(visitorText(en, foxes(3))).toBe('Ada brought 3 foxes.');
    expect(visitorText(tr, foxes(3))).toBe('Ada 3 tilki bıraktı.');
    const gone = (count: number) => note('', { kind: 'brush', brush: 'remove', count });
    expect(visitorText(en, gone(1))).toBe('A visitor took an animal away.');
    expect(visitorText(tr, gone(2))).toBe('Bir ziyaretçi 2 hayvanı kaldırdı.');
  });

  it('never fills in anything that a name contains', () => {
    const name = '{count} <b>$&';
    expect(visitorText(en, note(name, { kind: 'calm' }))).toBe(`${name} ended the disaster.`);
  });
});

it('tells how long to wait in short', () => {
  expect([1, 89, 90, 121].map((seconds) => waitText(tr, seconds))).toEqual([
    ...['1 sn', '89 sn', '2 dk', '3 dk'],
  ]);
  expect(refusalText(en, { reason: 'soon', wait: 57 })).toBe(
    'It is too early for this. Try again in 57 s.',
  );
  expect(refusalText(tr, { reason: 'flooded', wait: 0 })).toBe('Bu dünyada su sınırına ulaşıldı.');
});
