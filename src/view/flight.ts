import type { AnimalView } from '../live/frame.ts';
import { TRAITS, type Species } from '../sim/index.ts';

/** How high above the ground birds fly, in pixels of the art. */
const HEIGHTS: Partial<Record<Species, number>> = { songbird: 22, hawk: 34, owl: 26 };
/** Where they dive to while they hunt. */
const DIVE = 9;
/** How high they sit on a tree, from the lower edge of its cell. */
export const CROWN = 23;
/** Ticks until most of the way up or down is done. */
const CLIMB = 3;
/** After a longer break, or a way back in time, everyone is at once where it belongs. */
const BREAK = 60;

export const canFly = (species: Species): boolean => TRAITS[species].lives === 'air';

interface Wing {
  height: number;
  time: number;
}

/** Remembers how high every bird is, so that none of them jumps up or down. */
export class Wings {
  private readonly known = new Map<number, Wing>();

  /** The height of a bird at a time in ticks. `below` is where it sits when it does not fly. */
  heightOf(animal: AnimalView, flying: boolean, below: number, time: number): number {
    const { id, species, activity } = animal;
    const full = activity === 'hunt' ? DIVE : (HEIGHTS[species] ?? 0);
    const goal = flying ? full : below;
    const wing = this.known.get(id);
    if (!wing) {
      this.known.set(id, { height: goal, time });
      return goal;
    }
    const passed = time - wing.time;
    const near = passed < 0 || passed > BREAK ? 0 : Math.exp(-passed / CLIMB);
    wing.height = goal + (wing.height - goal) * near;
    if (Math.abs(wing.height - goal) < 0.05) wing.height = goal;
    wing.time = time;
    return wing.height;
  }

  /** Where a bird was seen last. */
  lastOf(id: number): number {
    return this.known.get(id)?.height ?? 0;
  }

  /** Forgets those that have not been seen for a long time. */
  tidy(time: number): void {
    if (this.known.size < 400) return;
    for (const [id, wing] of this.known)
      if (Math.abs(time - wing.time) > BREAK) this.known.delete(id);
  }
}

/** Where each one of a flock is, around the middle of it. The first ones are in front. */
const PLACES = [
  [0, 0],
  [-9, -4],
  [7, -7],
  [-3, 5],
  [10, 3],
] as const;
/** So many are drawn for a flock, and for one that has just split off. */
const SIZES: Partial<Record<Species, readonly [number, number]>> = {
  songbird: [5, 3],
  fish: [4, 3],
};

export interface Member {
  x: number;
  y: number;
  /** Lets them not all move alike. */
  phase: number;
}

/**
 * The members of a flock or shoal, which the world counts as one. For all others, there is only the
 * animal itself. If it is `lively`, they change places all the time, but only a little. From `far`
 * away, half of them are enough.
 */
export function eachMember(
  { species, adult, id }: AnimalView,
  time: number,
  lively: boolean,
  far: boolean,
  visit: (member: Member) => void,
): void {
  const whole = SIZES[species]?.[adult ? 0 : 1] ?? 1;
  const count = far ? Math.ceil(whole / 2) : whole;
  if (count === 1) {
    visit({ x: 0, y: 0, phase: 0 });
    return;
  }
  const turn = id % 2 === 0 ? 1 : -1;
  for (let index = 0; index < count; index++) {
    const [x, y] = PLACES[index] as (typeof PLACES)[number];
    const drift = lively ? time / 17 + index * 2.1 + id : index;
    visit({
      x: x * turn + Math.sin(drift) * 1.6,
      y: y + Math.cos(drift * 0.8) * 1.2,
      phase: index * 1.3,
    });
  }
}
