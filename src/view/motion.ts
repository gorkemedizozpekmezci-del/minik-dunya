import type { AnimalView } from '../live/frame.ts';
import { TICKS_PER_DAY, type Activity, type Species } from '../sim/index.ts';
import type { Pose } from './animals.ts';
import { CELL } from './camera.ts';

export interface Motion {
  /** Where the feet are, in pixels of the art. */
  x: number;
  y: number;
  moving: boolean;
  /** How much of the step is done, from 0 to 1. */
  progress: number;
}

/** Where an animal is at a time between two ticks. */
export function placeAnimal(animal: AnimalView, time: number, width: number, into: Motion): Motion {
  const { from, at, since, until, id } = animal;
  const moving = from !== at && time < until;
  const progress = from === at ? 0 : Math.min(1, Math.max(0, (time - since) / (until - since)));
  const [fromX, fromY] = [from % width, Math.floor(from / width)];
  const [atX, atY] = [at % width, Math.floor(at / width)];
  // Everyone keeps to another part of the cells, so that nobody sees the grid.
  const aside = ((id * 7) % 9) - 4;
  const below = ((id * 5) % 7) - 3;
  into.x = (fromX + (atX - fromX) * progress + 0.5) * CELL + aside;
  into.y = (fromY + (atY - fromY) * progress + 0.75) * CELL + below;
  into.moving = moving;
  into.progress = progress;
  return into;
}

/** What is seen of an animal: one of the pictures of a pose, some pixels above the ground. */
export interface Look {
  pose: Pose;
  picture: number;
  lift: number;
}

const RUNNING: ReadonlySet<Activity> = new Set(['hunt', 'flee', 'ashore', 'escape']);
/** How high it leaps with each step of a run. */
const LEAPS: Record<Species, number> = {
  rabbit: 5,
  squirrel: 4,
  deer: 4,
  boar: 2,
  fox: 2,
  wolf: 2,
  bear: 2,
  songbird: 2,
  hawk: 2,
  owl: 2,
  fish: 2,
  duck: 2,
  frog: 6,
};
/** These hop, with both hind legs at once. */
const HOPPERS: ReadonlySet<Species> = new Set(['rabbit', 'squirrel', 'frog']);
/** These mostly glide, and only beat their wings now and then. */
const GLIDERS: ReadonlySet<Species> = new Set(['hawk', 'owl']);
/** How high above the ground a climber sits on its tree. */
const PERCH = 6;
/** Ticks between two looks around, and for a breath. */
const PAUSE = 45;
const BREATH = 13;

/**
 * Chooses the picture of an animal. If it is not `lively`, someone prefers less motion: then only the
 * legs move, and only while it goes somewhere.
 */
export function lookAt(animal: AnimalView, motion: Motion, time: number, lively: boolean): Look {
  const { species, activity, adult, id } = animal;
  const still = (pose: Pose, picture = 0): Look => ({ pose, picture, lift: 0 });
  if (motion.moving) {
    const { progress } = motion;
    if (activity === 'blown') return { pose: 'run', picture: 1, lift: lively ? 11 : 0 };
    const running = RUNNING.has(activity);
    const arc = lively ? Math.sin(progress * Math.PI) : 0;
    if (HOPPERS.has(species)) {
      const picture = progress < 0.2 ? 0 : progress < 0.5 ? 1 : progress < 0.8 ? 2 : 3;
      return { pose: running ? 'run' : 'walk', picture, lift: arc * (adult ? LEAPS[species] : 3) };
    }
    const picture = Math.min(3, Math.floor(progress * 4));
    if (GLIDERS.has(species) && !running && Math.floor(time / 14 + id * 0.7) % 3 > 0) {
      // The wings are spread.
      return still('walk', 1);
    }
    if (!running) return still('walk', picture);
    // A fox jumps at what it hunts.
    const leap = species === 'fox' && activity === 'hunt' ? 5 : LEAPS[species];
    return { pose: 'run', picture, lift: arc * (adult ? leap : leap / 2) };
  }
  const beat = Math.floor(time / 3 + id);
  switch (activity) {
    case 'rest':
    case 'hibernate':
    case 'shelter':
      return still('sleep', lively ? Math.floor(time / BREATH + id * 0.37) % 2 : 0);
    case 'graze':
    case 'eat':
    case 'peck':
    case 'dabble':
    case 'snap':
    case 'mouse':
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
