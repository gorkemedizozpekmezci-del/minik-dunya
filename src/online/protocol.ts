import type { FromWorker, ToWorker } from '../live/protocol.ts';
import type { VisitorNote } from '../together/notes.ts';
import type { Farewell, Refusal } from '../together/protocol.ts';
import type { Patience } from './patience.ts';

/** How it stands with the shared world. */
export type Connection =
  | { phase: 'connecting' | 'here' }
  /** It is tried again after a while, all by itself. */
  | { phase: 'lost' }
  /** Nobody has looked at the page for a while. */
  | { phase: 'away' }
  /** It is not tried again until the user wants it. `apart`: the worlds did not stay the same. */
  | { phase: 'over'; reason: Farewell | 'apart' };

/**
 * Why something did not happen. `offline`: nobody has heard of it. `long`: only the first part of a
 * stroke was sent.
 */
export type No = Refusal | 'offline' | 'long';

export type VisitNews =
  | { kind: 'connection'; connection: Connection }
  /** The name that others see. It can have a number, if there was one like it already. */
  | { kind: 'name'; name: string }
  | { kind: 'people'; count: number }
  /** What visitors have done, from the oldest to the newest. */
  | { kind: 'notes'; notes: readonly VisitorNote[] }
  | { kind: 'patience'; patience: Patience }
  /** The owner has stopped the world, or lets it go on. */
  | { kind: 'paused'; isPaused: boolean }
  /** What this visitor wanted has happened. */
  | { kind: 'done' }
  /** It may work in so many seconds, or never with 0. */
  | { kind: 'refused'; reason: No; wait: number };

export type ToVisit =
  | ToWorker
  | { type: 'visit'; address: string; name: string }
  | { type: 'hidden'; isHidden: boolean }
  | { type: 'retry' };

export type FromVisit = FromWorker | { type: 'news'; news: VisitNews };
