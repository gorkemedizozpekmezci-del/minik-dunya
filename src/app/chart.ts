import type { HistoryState } from '../live/history.ts';
import { TICKS_PER_YEAR, type Species } from '../sim/index.ts';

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

/** Years for the axis, with their places in percent: at most six, however long the world lives. */
export function yearMarks(history: HistoryState): { year: number; place: number }[] {
  const ticks = (history.counts.rabbit.length - 1) * history.interval;
  const years = ticks / TICKS_PER_YEAR;
  let step = 1;
  for (let index = 0; years / step > 5; index++) step *= index % 3 === 1 ? 2.5 : 2;
  const marks: { year: number; place: number }[] = [];
  for (let passed = 0; passed === 0 || passed <= years; passed += step) {
    marks.push({ year: passed + 1, place: years === 0 ? 0 : (passed * 100) / years });
  }
  return marks;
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
