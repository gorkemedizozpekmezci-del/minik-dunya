import { TICKS_PER_DAY, TICKS_PER_SEASON, TICKS_PER_YEAR } from './limits.ts';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

/** Every world begins on a morning in spring. */
export function seasonAt(tick: number): Season {
  return SEASONS[Math.trunc((tick % TICKS_PER_YEAR) / TICKS_PER_SEASON)] as Season;
}

/** The parts of a day, by the tick when they end. A day begins in the morning. */
const DAY_ENDS = 720;
const DUSK_ENDS = 840;
const NIGHT_ENDS = 1080;

/** From 100 for the day to 0 for the night. It changes slowly at dusk and at dawn. */
export function daylightAt(tick: number): number {
  const time = tick % TICKS_PER_DAY;
  if (time < DAY_ENDS) return 100;
  if (time < DUSK_ENDS) return Math.trunc(((DUSK_ENDS - time) * 100) / (DUSK_ENDS - DAY_ENDS));
  if (time < NIGHT_ENDS) return 0;
  return Math.trunc(((time - NIGHT_ENDS) * 100) / (TICKS_PER_DAY - NIGHT_ENDS));
}

export function isNight(tick: number): boolean {
  return daylightAt(tick) < 40;
}

/** One number for the middle of each season. */
export type YearCurve = readonly [spring: number, summer: number, autumn: number, winter: number];

/** Goes evenly from the middle of a season to the middle of the next one. */
export function overYear(tick: number, curve: YearCurve): number {
  const since = (tick + TICKS_PER_YEAR - TICKS_PER_SEASON / 2) % TICKS_PER_YEAR;
  const season = Math.trunc(since / TICKS_PER_SEASON);
  const passed = since % TICKS_PER_SEASON;
  const from = curve[season] as number;
  const to = curve[(season + 1) % SEASONS.length] as number;
  return Math.trunc((from * (TICKS_PER_SEASON - passed) + to * passed) / TICKS_PER_SEASON);
}
