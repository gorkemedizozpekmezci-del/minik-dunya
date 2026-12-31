import { CELL } from './camera.ts';
import { placeAnimal, type Motion } from './motion.ts';
import type { AnimalView } from '../live/frame.ts';
import { TRAITS, type Species } from '../sim/index.ts';

/** So many steps are remembered. Older ones are gone. */
const MAX_STEPS = 700;
/** Ticks until a footprint is gone, and until it looks old. */
export const FADED = 500;
const OLD = 300;
/** Their prints are small, however old they are. */
const SMALL: ReadonlySet<Species> = new Set(['rabbit', 'squirrel', 'duck', 'frog']);
/** Where on the way of a step a foot comes down, and on which side. */
const FEET = [
  [0.2, -1],
  [0.7, 1],
] as const;

interface Step {
  animal: AnimalView;
  /** Whether it leaves large prints. */
  large: boolean;
}

/** What animals have left in snow and sand. */
export class Tracks {
  private steps: Step[] = [];
  private next = 0;
  private last = -1;
  private readonly motion: Motion = { x: 0, y: 0, moving: false, progress: 0 };

  constructor(private readonly width: number) {}

  /** To be called with a new tick, before its animals. Says whether they have to be looked at. */
  startTick(tick: number): boolean {
    // Someone went back in time, or to another world.
    if (tick < this.last || tick > this.last + FADED) {
      this.steps = [];
      this.next = 0;
      this.last = tick - 1;
    }
    return tick > this.last;
  }

  /** Remembers a step that has begun since the last tick. */
  add(animal: AnimalView, tick: number, isSoft: (at: number) => boolean): void {
    const { species, from, at, since } = animal;
    const { lives } = TRAITS[species];
    if (lives === 'air' || lives === 'water') return;
    if (from === at || since <= this.last || since > tick) return;
    if (!isSoft(from) && !isSoft(at)) return;
    const large = animal.adult && !SMALL.has(animal.species);
    this.steps[this.next] = { animal: { ...animal }, large };
    this.next = (this.next + 1) % MAX_STEPS;
  }

  endTick(tick: number): void {
    this.last = tick;
  }

  /** Goes through all prints that can be seen, in pixels of the art. */
  each(
    time: number,
    draw: (at: number, x: number, y: number, large: boolean, old: boolean) => void,
  ): void {
    for (const { animal, large } of this.steps) {
      const { since, until, from, at } = animal;
      const age = time - since;
      if (age < 0 || age > FADED) continue;
      const level = Math.floor(from / this.width) === Math.floor(at / this.width);
      for (const [share, side] of FEET) {
        const when = since + (until - since) * share;
        if (when > time) continue;
        const { x, y } = placeAnimal(animal, when, this.width, this.motion);
        const aside = large ? side * 1.5 : side;
        const [px, py] = level ? [x, y + aside * 0.7] : [x + aside, y];
        const cell = Math.floor(py / CELL) * this.width + Math.floor(px / CELL);
        draw(cell, Math.floor(px), Math.floor(py), large, age > OLD);
      }
    }
  }
}
