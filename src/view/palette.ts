import { SEASONS, TICKS_PER_SEASON, TICKS_PER_YEAR, seasonAt, type Season } from '../sim/index.ts';
import { INKS, TIP, inkOf } from './ground.ts';

/** From bare earth to thick grass, and the blades on it. */
const MEADOWS: Record<Season, readonly string[]> = {
  spring: INKS.slice(0, 10),
  summer: [
    ...['#cbb56a', '#b4b25e', '#9aae56', '#8ea850', '#84a14c'],
    ...['#ae9852', '#9c9a4c', '#859a47', '#799343', '#6c8b3e'],
  ],
  autumn: [
    ...['#c3a565', '#b9a25a', '#b09c50', '#a9964a', '#a08e46'],
    ...['#a68a4d', '#9d8846', '#94823e', '#8a7a39', '#807135'],
  ],
  winter: [
    ...['#b5a582', '#a89f77', '#9c986d', '#949167', '#8c8a61'],
    ...['#978867', '#8b835d', '#7f7c54', '#77754e', '#6f6e49'],
  ],
};

/** Flowers and what lies below trees have the color of thick grass in the other seasons. */
const HIDDEN: Record<Season, readonly number[]> = (() => {
  const flowers = (['petal', 'pink', 'blue', 'pollen'] as const).map(inkOf);
  const litter = (['cap', 'stem', 'litter'] as const).map(inkOf);
  return {
    spring: litter,
    summer: litter,
    autumn: flowers,
    winter: [...flowers, ...litter],
  };
})();
/** All colors of a season, in the order of `INKS`. Only what grows has seasons. */
const COLORS = Object.fromEntries(
  SEASONS.map((season) => {
    const grass = MEADOWS[season];
    const blades = grass.slice(TIP / 2);
    const colors = [...grass, ...blades, ...INKS.slice(TIP + blades.length)];
    for (const ink of HIDDEN[season]) colors[ink] = grass[TIP / 2 - 1] ?? '';
    return [season, colors];
  }),
) as unknown as Record<Season, readonly string[]>;

/** The colors change in so many steps, at the end of each season. */
const STEPS = 16;
const STEP_TICKS = 50;

/** The same number as long as the colors are the same. */
export function inkStep(tick: number): number {
  const season = Math.floor((tick % TICKS_PER_YEAR) / TICKS_PER_SEASON);
  const left = TICKS_PER_SEASON - (tick % TICKS_PER_SEASON);
  return season * STEPS + Math.max(0, STEPS - Math.ceil(left / STEP_TICKS));
}

export function toBytes(color: string): [number, number, number] {
  const value = parseInt(color.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function mix(from: string, to: string, share: number): string {
  const [a, b] = [toBytes(from), toBytes(to)];
  const parts = a.map((part, index) => Math.round(part + ((b[index] ?? 0) - part) * share));
  return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

/** The colors of the ground, in the order of `INKS`. */
export function inksAt(tick: number): readonly string[] {
  const season = seasonAt(tick);
  const next = SEASONS[(SEASONS.indexOf(season) + 1) % SEASONS.length] as Season;
  const share = (inkStep(tick) % STEPS) / STEPS;
  return COLORS[season].map((color, index) => mix(color, COLORS[next][index] ?? '', share));
}
