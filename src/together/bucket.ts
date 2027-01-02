import type { Allowance } from './limits.ts';

/** Counts how much of an allowance is left. */
export class Bucket {
  private left: number;

  constructor(
    private readonly allowance: Allowance,
    private at: number,
  ) {
    this.left = allowance.most;
  }

  /** Takes one if there is one. */
  take(now: number): boolean {
    if (this.wait(now) > 0) return false;
    this.left--;
    return true;
  }

  /** How long it takes until there is one, in milliseconds. */
  wait(now: number): number {
    const { most, pause } = this.allowance;
    // A clock that was set back must not lock anybody out.
    const more = Math.max(0, now - this.at) / pause;
    this.at = now;
    this.left = Math.min(most, this.left + more);
    return this.left >= 1 ? 0 : Math.ceil((1 - this.left) * pause);
  }

  isFull(now: number): boolean {
    return this.wait(now) === 0 && this.left === this.allowance.most;
  }
}
