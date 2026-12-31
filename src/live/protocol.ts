import type { Action, Snapshot, WorldEvent } from '../sim/index.ts';

/** How many times faster than normal a world runs. 0 is a pause. */
export const SPEEDS = [1, 2, 5] as const;
export type Speed = 0 | (typeof SPEEDS)[number];

export type ToWorker =
  | { type: 'start'; world: Snapshot }
  | { type: 'speed'; speed: Speed }
  /** What the user does to the world, also while it is paused. */
  | { type: 'act'; action: Action }
  /** Asks for a snapshot. */
  | { type: 'save' }
  /** Moves a paused world on by one tick. */
  | { type: 'step' }
  /** Gives an array back, to be used for another frame. */
  | { type: 'recycle'; frame: Int32Array<ArrayBuffer> };

export type FromWorker =
  | { type: 'world'; width: number; height: number; looks: Uint16Array }
  | { type: 'frame'; frame: Int32Array<ArrayBuffer>; events: WorldEvent[] }
  /** After the frame of the same tick. */
  | { type: 'saved'; world: Snapshot };
