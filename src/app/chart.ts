import type { HistoryState } from '../live/history.ts';
import { TICKS_PER_DAY, TICKS_PER_YEAR, type Species } from '../sim/index.ts';

const SCALES = [5, 10, 20, 30, 50, 80, 100, 150, 200, 300, 400, 600];

/** The end of the scale for the counts of a species. */
export function scaleFor(counts: readonly number[]): number {
  const most = Math.max(...counts);
  return SCALES.find((end) => end >= most) ?? most;
}

/** The line of a species in a box that is 100 wide and 100 high. */
export function linePath(counts: readonly number[], scale: number): string {
  const last = Math.max(1, counts.length - 1);
  return counts
    .map((count, index) => {
      const [x, y] = [(index * 100) / last, 100 - (count * 100) / scale];
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join('');
}

export interface TimeMarks {
  unit: 'day' | 'year';
  /** Where some of the days or years begin, in percent. */
  marks: { number: number; place: number }[];
}

/** Days for the axis, later years: at most six of them, however long the world lives. */
export function timeMarks(history: HistoryState): TimeMarks {
  const ticks = (history.counts.rabbit.length - 1) * history.interval;
  const unit = ticks < TICKS_PER_YEAR * 2 ? 'day' : 'year';
  const all = ticks / (unit === 'day' ? TICKS_PER_DAY : TICKS_PER_YEAR);
  let step = 1;
  for (let index = 0; all / step > 5; index++) step *= index % 3 === 1 ? 2.5 : 2;
  const marks: TimeMarks['marks'] = [];
  for (let passed = 0; passed === 0 || passed <= all; passed += step) {
    marks.push({ number: passed + 1, place: all === 0 ? 0 : (passed * 100) / all });
  }
  return { unit, marks };
}

export interface Summary {
  first: number;
  least: number;
  most: number;
}

export function summarize(history: HistoryState, species: Species): Summary {
  const counts = history.counts[species];
  return { first: counts[0] ?? 0, least: Math.min(...counts), most: Math.max(...counts) };
}
