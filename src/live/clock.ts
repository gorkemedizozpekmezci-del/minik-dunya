import { TICKS_PER_SECOND } from '../sim/index.ts';

/**
 * The time that is on the screen, in ticks with fractions. After tick 7, everything is known until
 * tick 8, so the time moves on smoothly in between and waits there if the next tick is late.
 */
export function advanceClock(shown: number, tick: number, seconds: number, speed: number): number {
  // Aims at the middle between two ticks, so that small delays do not show.
  const pull = 1 + (tick + 0.5 - shown) * 0.2;
  const next = shown + seconds * TICKS_PER_SECOND * speed * Math.max(0, pull);
  return Math.min(tick + 0.999, Math.max(tick, next));
}
