import { TICKS_PER_SECOND } from '../sim/index.ts';

/**
 * What one visitor may do to a world that belongs to all. These numbers are a first guess: they are
 * in one place to be changed when we know more.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const ticks = (seconds: number) => seconds * TICKS_PER_SECOND;

/** How many can be there at once: in all, and from the same address. */
export const MAX_VISITORS = 100;
export const MAX_FROM_ONE = 5;
/** Whoever has not said hello by now has to go. */
export const HELLO_TIME = 6 * SECOND;

/** So many at once, and then one more after each pause. */
export interface Allowance {
  most: number;
  pause: number;
}
/** New connections from the same address. */
export const ENTRIES: Allowance = { most: 10, pause: 10 * SECOND };
/** What one visitor wishes for, and what all of them together do. */
export const WISHES: Allowance = { most: 5, pause: 6 * SECOND };
export const ALL_WISHES: Allowance = { most: 6, pause: SECOND / 2 };
/** Messages of any kind. A page that follows the rules never gets close to it. */
export const MESSAGES: Allowance = { most: 30, pause: SECOND };
/** To get the whole world again is the most expensive message. */
export const RESYNCS: Allowance = { most: 4, pause: 20 * SECOND };
/** Messages that no page would send. */
export const MISTAKES: Allowance = { most: 3, pause: MINUTE };
/** Whoever had to go for that has to wait, and longer each time. */
export const FIRST_BAN = MINUTE;
export const LONGEST_BAN = 10 * MINUTE;

/** Animals that one stroke can put down or take away. */
export const MAX_ANIMALS_AT_ONCE = 5;
/** Nobody is put into a world that is fuller than this, in percent. The rest is for the young. */
export const FULL_FROM = 85;
/** A visitor never leaves fewer of a species than this. */
export const MIN_OF_SPECIES = 4;
/** Places where one stroke starts a fire. */
export const MAX_FIRES = 3;

/** What the land has to stay like, in percent of all cells. */
export const LAND = { leastWater: 8, mostWater: 35, leastTrees: 4, mostBarren: 30 } as const;

/** Between two disasters that someone has called, also fires and droughts. For all, in ticks. */
export const DISASTER_PAUSE = ticks(5 * 60);
/** The same for all that come from one address, and for those who have just come. */
export const OWN_DISASTER_PAUSE = 15 * MINUTE;
export const NEWCOMER_TIME = MINUTE;
/** Between two changes of the weather, in ticks. */
export const WEATHER_PAUSE = ticks(45);
/** A disaster can be seen for this long before anybody ends it, in ticks. */
export const CALM_AFTER = ticks(20);
/** One's own last stroke can be taken back for so long, in ticks. */
export const UNDO_TIME = ticks(120);

/** Notes about what visitors did. Their names are forgotten after a week. */
export const MAX_NOTES = 100;
export const NAME_TIME = 7 * 24 * 60 * MINUTE;
