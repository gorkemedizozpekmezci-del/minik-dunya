import { describe, expect, it } from 'vitest';
import type { HistoryState } from '../live/history.ts';
import { SPECIES, forSpecies } from '../sim/index.ts';
import { linePath, scaleFor, summarize, timeMarks } from './chart.ts';
import { LIVING, LIVINGS } from './groups.ts';

const history = (samples: number, interval = 50): HistoryState => {
  const rabbit = Array.from({ length: samples }, (_, index) => index);
  return { interval, counts: forSpecies(() => rabbit) };
};

it('shows every species in one group', () => {
  expect(LIVINGS).toEqual(['land', 'air', 'water']);
  expect(LIVINGS.flatMap((group) => LIVING[group])).toEqual([...SPECIES]);
  expect(LIVING.water).toEqual(['fish', 'duck', 'frog']);
});

describe('the chart', () => {
  it('has a round scale that fits every count', () => {
    expect([[0], [5, 3], [6], [213, 90], [600]].map(scaleFor)).toEqual([5, 5, 10, 300, 600]);
  });

  it('draws from the first count to the last', () => {
    expect(linePath([0, 5, 10], 10)).toBe('M0.00 100.00L50.00 50.00L100.00 0.00');
    expect(linePath([4], 5)).toBe('M0.00 20.00');
  });

  it('marks the beginnings of some days, and later of some years', () => {
    expect(timeMarks(history(1))).toEqual({ unit: 'day', marks: [{ number: 1, place: 0 }] });
    expect(timeMarks(history(49))).toEqual({
      unit: 'day',
      marks: [
        { number: 1, place: 0 },
        { number: 2, place: 50 },
        { number: 3, place: 100 },
      ],
    });
    for (const [interval, unit] of [
      [50, 'day'],
      [100, 'year'],
      [51_200, 'year'],
    ] as const) {
      const all = timeMarks(history(300, interval));
      expect(all.unit).toBe(unit);
      expect(all.marks.length).toBeGreaterThan(2);
      expect(all.marks.length).toBeLessThanOrEqual(6);
      expect(all.marks.every(({ number, place }) => Number.isInteger(number) && place <= 100)).toBe(
        true,
      );
    }
  });

  it('sums up a species', () => {
    const counts = [5, 2, 9, 4];
    const all = forSpecies(() => counts);
    expect(summarize({ interval: 50, counts: all }, 'fox')).toEqual({
      first: 5,
      least: 2,
      most: 9,
    });
  });
});
