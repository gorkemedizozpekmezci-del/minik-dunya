import { describe, expect, it } from 'vitest';
import type { WorldEvent } from '../sim/index.ts';
import { animals } from '../sim/testing.ts';
import { Chronicle, MAX_ENTRIES, startChronicle } from './chronicle.ts';

const born = (species: 'rabbit' | 'fox' | 'fish', mother: number): WorldEvent => ({
  kind: 'born',
  at: 7,
  species,
  mother,
  count: 2,
});

describe('the chronicle', () => {
  it('tells what matters, with its place, and the newest first', () => {
    const chronicle = new Chronicle(startChronicle(animals({ rabbit: 10 })));
    const counts = animals({ rabbit: 8 });
    chronicle.add(5, [{ kind: 'arrived', at: 3, species: 'wolf', count: 4 }], counts, 0);
    chronicle.add(
      9,
      [
        { kind: 'fire', at: 12 },
        { kind: 'weather', weather: 'rain', before: 'clear' },
        { kind: 'gone', at: 4, species: 'deer' },
        { kind: 'fireEnded', at: 12, count: 30 },
      ],
      counts,
      0,
    );
    expect(chronicle.entries.map(({ at, tick, note }) => [note.kind, at, tick])).toEqual([
      ['fireEnded', 12, 9],
      ['gone', 4, 9],
      ['weather', null, 9],
      ['fire', 12, 9],
      ['arrived', 3, 5],
    ]);
    expect(new Set(chronicle.entries.map(({ id }) => id)).size).toBe(5);
  });

  it('only tells about the life of the animal that is followed', () => {
    const chronicle = new Chronicle(startChronicle(animals({})));
    const events: WorldEvent[] = [
      born('rabbit', 5),
      born('rabbit', 6),
      { kind: 'died', at: 1, id: 5, species: 'rabbit', cause: 'age' },
      { kind: 'died', at: 1, id: 6, species: 'rabbit', cause: 'fire' },
      { kind: 'caught', at: 1, id: 5, species: 'rabbit', hunter: 'fox' },
      { kind: 'caught', at: 1, id: 8, species: 'rabbit', hunter: 'fox' },
      { kind: 'removed', id: 5 },
    ];
    chronicle.add(1, events, animals({}), 5);
    expect(chronicle.entries.map(({ note }) => note)).toEqual([
      { kind: 'caught', id: 5, hunter: 'fox' },
      { kind: 'died', id: 5, cause: 'age' },
      { kind: 'young', mother: 5, count: 2 },
    ]);
    // A flock has no young: it splits.
    const flocks = new Chronicle(startChronicle(animals({})));
    flocks.add(1, [born('fish', 9)], animals({}), 9);
    expect(flocks.entries.map(({ note }) => note)).toEqual([{ kind: 'split', mother: 9 }]);
    const before = chronicle.entries;
    chronicle.add(2, events, animals({}), 0);
    expect(chronicle.entries).toBe(before);
  });

  it('tells about the first young of each species, and each new crowd once', () => {
    const chronicle = new Chronicle(startChronicle(animals({ rabbit: 60 })));
    chronicle.add(1, [born('rabbit', 1), born('rabbit', 2)], animals({ rabbit: 99 }), 0);
    chronicle.add(2, [born('rabbit', 1), born('rabbit', 2)], animals({ rabbit: 160 }), 0);
    chronicle.add(3, [born('fox', 3)], animals({ rabbit: 80 }), 0);
    chronicle.add(4, [born('rabbit', 1)], animals({ rabbit: 170 }), 0);
    expect(chronicle.entries.map(({ note }) => note)).toEqual([
      { kind: 'firstborn', species: 'fox', mother: 3 },
      { kind: 'many', species: 'rabbit', count: 150 },
      { kind: 'firstborn', species: 'rabbit', mother: 1 },
    ]);
  });

  it('tells about seasons, and about a clear sky only after a drought', () => {
    const chronicle = new Chronicle(startChronicle(animals({})));
    const events: WorldEvent[] = [
      { kind: 'season', season: 'winter' },
      { kind: 'weather', weather: 'snow', before: 'clear' },
      { kind: 'weather', weather: 'clear', before: 'snow' },
      { kind: 'weather', weather: 'drought', before: 'clear' },
      { kind: 'weather', weather: 'clear', before: 'drought' },
    ];
    for (const [tick, event] of events.entries()) chronicle.add(tick, [event], animals({}), 0);
    expect(chronicle.entries.map(({ note }) => note)).toEqual([
      { kind: 'weather', weather: 'clear' },
      { kind: 'weather', weather: 'drought' },
      { kind: 'weather', weather: 'snow' },
      { kind: 'season', season: 'winter' },
    ]);
  });

  it('tells how a disaster begins and ends, but not about each bolt', () => {
    const chronicle = new Chronicle(startChronicle(animals({})));
    const events: WorldEvent[] = [
      { kind: 'disaster', disaster: 'storm', at: null },
      { kind: 'lightning', at: 7 },
      { kind: 'disasterEnded', disaster: 'storm', at: null, count: 9 },
      { kind: 'disaster', disaster: 'quake', at: 12 },
    ];
    for (const [tick, event] of events.entries()) chronicle.add(tick, [event], animals({}), 0);
    expect(chronicle.entries.map(({ at, note }) => ({ at, note }))).toEqual([
      { at: 12, note: { kind: 'disaster', disaster: 'quake' } },
      { at: null, note: { kind: 'disasterEnded', disaster: 'storm', count: 9 } },
      { at: null, note: { kind: 'disaster', disaster: 'storm' } },
    ]);
  });

  it('forgets what is long ago', () => {
    const chronicle = new Chronicle(startChronicle(animals({})));
    for (let tick = 0; tick < 1000; tick++) {
      chronicle.add(tick, [{ kind: 'fire', at: 1 }], animals({}), 0);
    }
    expect(chronicle.entries).toHaveLength(MAX_ENTRIES);
    expect(chronicle.entries[0]?.tick).toBe(999);
  });

  it('goes on after it was saved', () => {
    const chronicle = new Chronicle(startChronicle(animals({ rabbit: 60 })));
    chronicle.add(5, [born('rabbit', 1)], animals({ rabbit: 62 }), 0);
    chronicle.add(
      6,
      [{ kind: 'weather', weather: 'rain', before: 'clear' }],
      animals({ rabbit: 62 }),
      0,
    );
    const again = new Chronicle(chronicle.save());
    expect(again.entries).toEqual(chronicle.entries);
    // It remembers the first young ones, and how many there were.
    again.add(9, [born('rabbit', 2)], animals({ rabbit: 64 }), 0);
    expect(again.entries).toHaveLength(2);
    again.add(9, [born('fox', 3)], animals({ rabbit: 64, fox: 2 }), 0);
    expect(new Set(again.entries.map(({ id }) => id)).size).toBe(3);
  });
});
