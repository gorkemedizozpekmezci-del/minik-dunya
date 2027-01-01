import type { AnimalView } from '../live/frame.ts';
import { TRAITS, type Activity, type Species } from '../sim/index.ts';
import { BEASTS, isBeast } from './beasts.ts';
import { CELL } from './camera.ts';
import type { Motion } from './motion.ts';
import { strideOf } from './rig.ts';

/** How an animal goes: step by step, fast, or with a single leap onto its prey. */
export type Pace = 'walk' | 'run' | 'leap';

/** In a hurry, even if the way is so hard that they are slow. */
const HURRIED: ReadonlySet<Activity> = new Set(['flee', 'ashore', 'escape']);
/** These hop, with both hind legs at once: from the middle of a cell to that of the next one. */
const HOPPERS: ReadonlySet<Species> = new Set(['rabbit', 'squirrel', 'frog']);
/** How high it gets in a hop or a gallop. */
const HEIGHTS: Record<Species, readonly [walk: number, run: number]> = {
  rabbit: [3, 5],
  squirrel: [2, 4],
  deer: [0, 4],
  boar: [0, 2],
  fox: [0, 2],
  wolf: [0, 2],
  bear: [0, 2],
  songbird: [0, 2],
  hawk: [0, 2],
  owl: [0, 2],
  fish: [0, 2],
  duck: [0, 2],
  frog: [5, 6],
};
/** How high hunters jump at their prey. Who flies comes from above. */
const POUNCES: Partial<Record<Species, number>> = { fox: 9, wolf: 7 };
/** The young have shorter legs. */
const YOUNG = 0.6;
/** A hop begins and ends on the ground: so much of it is over when it takes off. */
const CONTACT = 0.16;
/** When all feet are in the air in a gallop, see `runAt`. */
const AIRBORNE = 0.44;
/** Ticks until an animal that stops in the middle of a gallop is on the ground. */
const LANDING = 2;
/** After a longer break, nobody knows any more how an animal has walked. */
const BREAK = 60;

export const hops = (species: Species): boolean => HOPPERS.has(species);
/** Whether it jumps onto its prey. */
export const pounces = ({ species, adult }: AnimalView): boolean => adult && species in POUNCES;

export function paceOf(animal: AnimalView, { length }: Motion): Pace {
  const { species, activity, since, until } = animal;
  // Whoever has caught something goes there, and eats.
  if (activity === 'eat') return pounces(animal) ? 'leap' : 'run';
  if (HURRIED.has(activity)) return 'run';
  const { walk } = TRAITS[species];
  // Diagonal steps take longer, as in `moves.ts`.
  return until - since < (length > CELL ? Math.trunc((walk * 7) / 5) : walk) ? 'run' : 'walk';
}

/** How many of its steps an animal makes on a way. */
function stepsOn(length: number, { species, adult }: AnimalView, pace: Pace): number {
  if (pace === 'leap' || hops(species)) return 1;
  if (!isBeast(species)) return length / CELL;
  return length / strideOf(BEASTS[species][adult ? 'adult' : 'young'], pace === 'run');
}

/** How high an animal is at a moment of its step, from 0 to 1. Each hop and each leap is a fall. */
export function liftAt({ species, adult }: AnimalView, pace: Pace, phase: number): number {
  const turn = phase % 1;
  const fall = (share: number) => Math.max(0, 4 * share * (1 - share));
  if (pace === 'leap') return fall(phase) * (POUNCES[species] ?? 0);
  const height = HEIGHTS[species][pace === 'run' ? 1 : 0] * (adult ? 1 : YOUNG);
  if (hops(species)) return fall((turn - CONTACT) / (1 - 2 * CONTACT)) * height;
  return ((1 + Math.cos((turn - AIRBORNE) * Math.PI * 2)) / 2) ** 2 * height;
}

interface Walk {
  since: number;
  until: number;
  /** Where in its step it was when this way began, and how much of it the way takes. */
  phase: number;
  steps: number;
  /** How high it was when it stopped. */
  height: number;
  time: number;
}

/**
 * Remembers how far everyone is in its step, so that the next cell goes on with it. Otherwise, all legs
 * would begin again at every border that nobody can see.
 */
export class Gaits {
  private readonly known = new Map<number, Walk>();

  /** Adds to a motion where an animal is in its step. */
  follow(animal: AnimalView, motion: Motion, time: number, lively: boolean): void {
    const { id, since, until } = animal;
    const pace = paceOf(animal, motion);
    let walk = this.known.get(id);
    if (walk?.since !== since || walk.until !== until) {
      // It goes on without a break.
      const before = walk && walk.steps > 0 && walk.until === since ? walk : undefined;
      const phase = before ? (before.phase + before.steps) % 1 : 0;
      const goes = motion.length > 0;
      // Every leap begins on the ground.
      const fresh = pace === 'leap' || hops(animal.species);
      walk = {
        since,
        until,
        phase: goes && !fresh ? phase : 0,
        steps: goes ? stepsOn(motion.length, animal, pace) : 0,
        height: !goes && before ? before.height : 0,
        time,
      };
      if (goes) walk.height = pace === 'run' ? liftAt(animal, pace, walk.phase + walk.steps) : 0;
      this.known.set(id, walk);
    }
    walk.time = time;
    motion.phase = walk.phase + walk.steps * motion.progress;
    const landed = motion.length > 0 ? 1 : Math.min(1, Math.max(0, (time - since) / LANDING));
    motion.height = lively ? walk.height * (1 - landed) : 0;
  }

  get size(): number {
    return this.known.size;
  }

  /** Forgets those that have not been seen for a long time. */
  tidy(time: number): void {
    if (this.known.size < 400) return;
    for (const [id, walk] of this.known)
      if (Math.abs(time - walk.time) > BREAK) this.known.delete(id);
  }
}
