import { SPECIES, forSpecies, type Species } from '../sim/index.ts';

/** How many animals there were, from the beginning of a world until now. */
export interface HistoryState {
  /** Ticks from one count to the next. The first one is at tick 0. */
  interval: number;
  counts: Readonly<Record<Species, readonly number[]>>;
}

export const FIRST_INTERVAL = 50;
/** An even number, so that the last count stays when every second one is forgotten. */
export const MAX_SAMPLES = 300;

export function startHistory(counts: Readonly<Record<Species, number>>): HistoryState {
  return { interval: FIRST_INTERVAL, counts: forSpecies((species) => [counts[species]]) };
}

/**
 * Adds the count of a tick, if one is due. When there are too many, every second one is forgotten.
 * So the whole life of a world always fits, and only gets coarser.
 */
export function record(
  history: HistoryState,
  tick: number,
  counts: Readonly<Record<Species, number>>,
): HistoryState {
  const { interval } = history;
  if (tick % interval !== 0) return history;
  const index = tick / interval;
  if (SPECIES.every((species) => history.counts[species][index] === counts[species]))
    return history;
  const add = (species: Species) => [...history.counts[species].slice(0, index), counts[species]];
  if (index < MAX_SAMPLES) return { interval, counts: forSpecies(add) };
  return {
    interval: interval * 2,
    counts: forSpecies((species) => add(species).filter((_, at) => at % 2 === 0)),
  };
}
