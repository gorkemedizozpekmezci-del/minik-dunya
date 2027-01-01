import type { AnimalView } from '../live/frame.ts';
import { TICKS_PER_DAY, type Species } from '../sim/index.ts';
import type { Pose } from './animals.ts';
import { BEAST_STEPS, isBeast } from './beasts.ts';
import { CELL } from './camera.ts';
import { hops, liftAt, paceOf, pounces } from './gait.ts';

export interface Motion {
  /** Where the feet are, in pixels of the art. */
  x: number;
  y: number;
  moving: boolean;
  /** How much of the way to the next cell is done, from 0 to 1, and how long it is. */
  progress: number;
  length: number;
  /** How many steps its legs have made, and how high it still is after a run. See `gait.ts`. */
  phase: number;
  height: number;
}

export const newMotion = (): Motion => ({
  x: 0,
  y: 0,
  moving: false,
  progress: 0,
  length: 0,
  phase: 0,
  height: 0,
});

/** Ticks for the last jump onto the prey. The meal itself takes longer. */
const POUNCE = 4;

/** How much of the time from one tick to another has passed, from 0 to 1. All of it, if it is none. */
export const shareOf = (time: number, since: number, until: number): number =>
  until <= since ? 1 : Math.min(1, Math.max(0, (time - since) / (until - since)));

/** Where an animal is at a time between two ticks. */
export function placeAnimal(animal: AnimalView, time: number, width: number, into: Motion): Motion {
  const { from, at, since, activity, id } = animal;
  const until = activity === 'eat' ? Math.min(animal.until, since + POUNCE) : animal.until;
  const moving = from !== at && time < until;
  const progress = from === at ? 0 : shareOf(time, since, until);
  const [fromX, fromY] = [from % width, Math.floor(from / width)];
  const [atX, atY] = [at % width, Math.floor(at / width)];
  // Everyone keeps to another part of the cells, so that nobody sees the grid.
  const aside = ((id * 7) % 9) - 4;
  const below = ((id * 5) % 7) - 3;
  into.x = (fromX + (atX - fromX) * progress + 0.5) * CELL + aside;
  into.y = (fromY + (atY - fromY) * progress + 0.75) * CELL + below;
  into.moving = moving;
  into.progress = progress;
  into.length = Math.hypot(atX - fromX, atY - fromY) * CELL;
  return into;
}

/** What is seen of an animal: one of the pictures of a pose, some pixels above the ground. */
export interface Look {
  pose: Pose;
  picture: number;
  lift: number;
}

/** These mostly glide, and only beat their wings now and then. */
const GLIDERS: ReadonlySet<Species> = new Set(['hawk', 'owl']);
/** How high above the ground a climber sits on its tree. */
const PERCH = 6;
/** Ticks between two looks around, and for a breath. */
const PAUSE = 45;
const BREATH = 13;

/** Up with the front legs first, stretched out, and down on them. */
const leapPicture = (share: number) => (share < 0.3 ? 0 : share < 0.7 ? 1 : 2);

/**
 * Chooses the picture of an animal. If it is not `lively`, someone prefers less motion: then only the
 * legs move, and only while it goes somewhere.
 */
export function lookAt(animal: AnimalView, motion: Motion, time: number, lively: boolean): Look {
  const { species, activity, adult, id } = animal;
  const still = (pose: Pose, picture = 0): Look => ({ pose, picture, lift: motion.height });
  if (motion.moving) {
    if (activity === 'blown') return { pose: 'run', picture: 1, lift: lively ? 11 : 0 };
    const pace = paceOf(animal, motion);
    const lift = lively ? liftAt(animal, pace, motion.phase) : 0;
    const turn = motion.phase % 1;
    if (pace === 'leap') return { pose: pace, picture: leapPicture(motion.progress), lift };
    if (isBeast(species)) {
      // The closest of the pictures.
      return { pose: pace, picture: Math.round(turn * BEAST_STEPS) % BEAST_STEPS, lift };
    }
    if (hops(species)) {
      const picture = turn < 0.18 ? 0 : turn < 0.5 ? 1 : turn < 0.82 ? 2 : 3;
      return { pose: pace, picture, lift };
    }
    if (GLIDERS.has(species) && pace === 'walk' && Math.floor(time / 14 + id * 0.7) % 3 > 0) {
      // The wings are spread.
      return still('walk', 1);
    }
    return { pose: pace, picture: Math.floor(turn * 4), lift };
  }
  const beat = Math.floor(time / 3 + id);
  switch (activity) {
    case 'rest':
    case 'hibernate':
    case 'shelter':
      return still('sleep', lively ? Math.floor(time / BREATH + id * 0.37) % 2 : 0);
    case 'mouse': {
      // Now and then, a fox jumps up and comes down on the mouse.
      const { since, until } = animal;
      if (species === 'fox' && pounces(animal) && lively && (since + id * 3) % 5 === 0) {
        const share = shareOf(time, since, until);
        return { pose: 'leap', picture: leapPicture(share), lift: liftAt(animal, 'leap', share) };
      }
      return still('eat', lively && beat % 3 === 0 ? 1 : 0);
    }
    case 'graze':
    case 'eat':
    case 'peck':
    case 'dabble':
    case 'snap':
      return still('eat', lively && beat % 3 === 0 ? 1 : 0);
    case 'drink':
      // Long draughts.
      return still('eat', lively && beat % 6 === 0 ? 1 : 0);
    case 'dig':
    case 'bury':
      // The ground flies.
      return still('eat', lively && beat % 2 === 0 ? 1 : 0);
    case 'nibble':
      // Squirrels sit up and hold a nut. Others look for them below the tree.
      if (species !== 'squirrel' || !adult) return still('eat', lively && beat % 3 === 0 ? 1 : 0);
      return still('rare', lively && beat % 3 === 0 ? 1 : 0);
    case 'climb':
      return { pose: 'stand', picture: 0, lift: PERCH };
    case 'pick':
      // Berries hang higher than grass.
      return lively && beat % 4 === 0 ? still('stand') : still('eat', 1);
    default: {
      if (!lively) return still('stand');
      const turn = Math.floor(time / PAUSE + id * 0.61);
      if (activity === 'idle' && adult && (turn * 7 + id) % 5 === 0) return still('rare');
      return still('stand', Math.floor(time + id * 13) % 43 < 2 ? 1 : 0);
    }
  }
}

/** Where the sun is: how far shadows reach to the right, and how clear they are. */
export interface Sun {
  /** Pixels to the side for each pixel of height. */
  lean: number;
  /** From 0 to 1. */
  strength: number;
}

/** The sun rises before the day begins, and goes down when the night begins. */
const [SUNRISE, SUNSET] = [TICKS_PER_DAY - 120, 840];
const LONGEST = 1.1;
/** For those who do not want nights, or less motion: a sun that stays where it is. */
const STILL_SUN = 0.6;

/** `clear` is 1 for a day without clouds, and 0 for a night or a day of rain. */
export function sunAt(time: number, clear: number, still: boolean): Sun {
  if (still) return { lean: STILL_SUN, strength: clear };
  const up = (time + TICKS_PER_DAY - SUNRISE) % TICKS_PER_DAY;
  const share = Math.min(1, up / (SUNSET + TICKS_PER_DAY - SUNRISE));
  return { lean: (share * 2 - 1) * LONGEST, strength: clear };
}
