import { describe, expect, it } from 'vitest';
import type { HistoryState } from '../live/history.ts';
import { linePath, scaleFor, summarize, yearMarks } from './chart.ts';

const history = (samples: number, interval = 50): HistoryState => {
  const rabbit = Array.from({ length: samples }, (_, index) => index);
  return { interval, counts: { rabbit, deer: rabbit, fox: rabbit, wolf: rabbit } };
};

describe('the chart', () => {
  it('has a round scale that fits every count', () => {
    expect([[0], [5, 3], [6], [213, 90], [600]].map(scaleFor)).toEqual([5, 5, 10, 300, 600]);
  });

  it('draws from the first count to the last', () => {
    expect(linePath([0, 5, 10], 10)).toBe('M0.00 100.00L50.00 50.00L100.00 0.00');
    expect(linePath([4], 5)).toBe('M0.00 20.00');
  });

  it('marks the beginnings of some years', () => {
    expect(yearMarks(history(1))).toEqual([{ year: 1, place: 0 }]);
    expect(yearMarks(history(25))).toEqual([
      { year: 1, place: 0 },
      { year: 2, place: 50 },
      { year: 3, place: 100 },
    ]);
    for (const interval of [50, 400, 51_200]) {
      const marks = yearMarks(history(300, interval));
      expect(marks.length).toBeGreaterThan(2);
      expect(marks.length).toBeLessThanOrEqual(6);
      expect(marks.every(({ year, place }) => Number.isInteger(year) && place <= 100)).toBe(true);
    }
  });

  it('sums up a species', () => {
    const counts = [5, 2, 9, 4];
    const all = { rabbit: counts, deer: counts, fox: counts, wolf: counts };
    expect(summarize({ interval: 50, counts: all }, 'fox')).toEqual({
      first: 5,
      least: 2,
      most: 9,
    });
  });
});
