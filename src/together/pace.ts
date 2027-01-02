import { TICKS_PER_SECOND } from '../sim/index.ts';

/** How many ticks a visitor stays behind the keeper, so that most deeds are known in time. */
export const DELAY = 5;
/** On a bad connection, it gets more. */
export const MAX_DELAY = 20;
/** Without any news, a visitor waits after so many ticks. The keeper has a beat of 80 ticks. */
export const MAX_AHEAD = 120;
/** How many of the last messages tell what time it is for the keeper. */
const MEMORY = 10;
const TICK = 1000 / TICKS_PER_SECOND;

/**
 * Which tick a visitor should see now. Nobody compares clocks: each message tells which tick it was
 * for the keeper a moment ago. The one that took the least time on its way is the best of them.
 */
export class Pace {
  delay = DELAY;
  private readonly news: { tick: number; now: number }[] = [];
  private heard: number;
  private isStill = false;
  /** The tick to be seen, with fractions. */
  private shown: number;

  constructor(
    tick: number,
    private now: number,
  ) {
    this.heard = tick;
    this.shown = tick - DELAY;
    this.hear(tick, now);
  }

  /** The keeper has stopped at this tick, so there is nothing to stay behind of. */
  hold(tick: number, now: number): void {
    this.hear(tick, now);
    this.isStill = true;
  }

  /** A message from the keeper has come, about this tick. */
  hear(tick: number, now: number): void {
    // Whatever was known from before says nothing about the time after a break.
    if (this.isStill) this.news.length = 0;
    this.isStill = false;
    this.heard = tick;
    this.news.push({ tick, now });
    if (this.news.length > MEMORY) this.news.shift();
    const age = this.keeperAt(now) - tick;
    // Goes up at once, and back only little by little.
    this.delay = Math.min(MAX_DELAY, Math.max(DELAY, age + 1, this.delay - 0.1));
  }

  /** Gets closer to where it should be without a jump, and never goes back. */
  advance(now: number): number {
    const passed = Math.max(0, now - this.now) / TICK;
    this.now = now;
    const due = this.isStill ? this.heard : this.keeperAt(now) - this.delay;
    const gap = due - (this.shown + passed);
    // Up to four times as fast, or standing still, but never further than it should go.
    const pull = Math.min(3, Math.max(-1, gap * 0.1)) * passed;
    const change = gap > 0 ? Math.min(gap, pull) : Math.max(gap, pull);
    const last = this.isStill ? this.heard : this.heard + MAX_AHEAD;
    const next = Math.min(this.shown + passed + change, last);
    this.shown = Math.max(this.shown, next);
    return Math.floor(this.shown);
  }

  private keeperAt(now: number): number {
    return Math.max(...this.news.map((one) => one.tick + (now - one.now) / TICK));
  }
}
