import { Bucket } from './bucket.ts';
import {
  ENTRIES,
  FIRST_BAN,
  LONGEST_BAN,
  MAX_FROM_ONE,
  MAX_VISITORS,
  OWN_DISASTER_PAUSE,
} from './limits.ts';
import type { Farewell } from './protocol.ts';

/** What is known about an address. It is never written down, and soon forgotten. */
interface Source {
  here: number;
  entries: Bucket;
  /** How often someone from there had to go, and until when nobody can come. */
  bans: number;
  bannedUntil: number;
  /** When the next disaster can be called from there. */
  nextDisaster: number;
}

/** Decides who can come in. Addresses are only compared with each other. */
export class Gate {
  private readonly sources = new Map<string, Source>();
  private here = 0;

  /** Returns why someone cannot come in. Whoever can also has to leave again. */
  enter(from: string, now: number): Farewell | null {
    this.forget(now);
    const source = this.about(from, now);
    if (now < source.bannedUntil || !source.entries.take(now)) return 'flood';
    if (source.here >= MAX_FROM_ONE) return 'many';
    if (this.here >= MAX_VISITORS) return 'full';
    source.here++;
    this.here++;
    return null;
  }

  leave(from: string): void {
    const source = this.sources.get(from);
    if (!source) return;
    source.here--;
    this.here--;
  }

  /** Nobody from there can come for a while. */
  ban(from: string, now: number): void {
    const source = this.about(from, now);
    source.bannedUntil = now + Math.min(LONGEST_BAN, FIRST_BAN * 2 ** source.bans);
    source.bans++;
  }

  /** How long it takes until a disaster can be called from there, in milliseconds. */
  disasterWait(from: string, now: number): number {
    return Math.max(0, this.about(from, now).nextDisaster - now);
  }

  countDisaster(from: string, now: number): void {
    this.about(from, now).nextDisaster = now + OWN_DISASTER_PAUSE;
  }

  /** How many addresses it remembers. */
  get size(): number {
    return this.sources.size;
  }

  private about(from: string, now: number): Source {
    let source = this.sources.get(from);
    if (!source) {
      const entries = new Bucket(ENTRIES, now);
      source = { here: 0, entries, bans: 0, bannedUntil: 0, nextDisaster: 0 };
      this.sources.set(from, source);
    }
    return source;
  }

  private forget(now: number): void {
    for (const [from, { here, entries, bannedUntil, nextDisaster }] of this.sources) {
      // A ban is remembered a little longer than it lasts, so that the next one can be longer.
      const isOver = now >= bannedUntil + (bannedUntil > 0 ? LONGEST_BAN : 0);
      if (here === 0 && isOver && now >= nextDisaster && entries.isFull(now)) {
        this.sources.delete(from);
      }
    }
  }
}
