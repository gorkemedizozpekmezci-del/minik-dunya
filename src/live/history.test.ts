import { forSpecies } from '../sim/index.ts';
import { describe, expect, it } from 'vitest';
import { animals } from '../sim/testing.ts';
import { FIRST_INTERVAL, MAX_SAMPLES, record, startHistory } from './history.ts';

describe('the history of a world', () => {
  it('counts now and then, and only changes when there is something new', () => {
    const start = startHistory(animals({ rabbit: 10 }));
    expect(record(start, 0, animals({ rabbit: 10 }))).toBe(start);
    expect(record(start, FIRST_INTERVAL - 1, animals({ rabbit: 20 }))).toBe(start);
    const next = record(start, FIRST_INTERVAL, animals({ rabbit: 20, fox: 1 }));
    expect(next.counts).toEqual({
      ...forSpecies(() => [0, 0]),
      rabbit: [10, 20],
      fox: [0, 1],
    });
    // A brush was used in a pause.
    const again = record(next, FIRST_INTERVAL, animals({ rabbit: 21 }));
    expect(again.counts.rabbit).toEqual([10, 21]);
  });

  it('always fits the whole life of a world', () => {
    let history = startHistory(animals({ rabbit: 0 }));
    for (let tick = 0; tick <= 100_000; tick += FIRST_INTERVAL) {
      history = record(history, tick, animals({ rabbit: tick / FIRST_INTERVAL }));
      const { interval, counts } = history;
      expect(counts.rabbit).toHaveLength(Math.floor(tick / interval) + 1);
      expect(counts.rabbit.length).toBeLessThanOrEqual(MAX_SAMPLES);
      expect(counts.rabbit.at(-1)).toBe((Math.floor(tick / interval) * interval) / FIRST_INTERVAL);
    }
    expect(history.interval).toBeGreaterThan(FIRST_INTERVAL);
    expect(history.counts.rabbit[1]).toBe(history.interval / FIRST_INTERVAL);
  });
});
