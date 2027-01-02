import type { Action, Brush, Snapshot, WorldEvent } from '../sim/index.ts';

/** How many times faster than normal a world runs. 0 is a pause. */
export const SPEEDS = [1, 2, 5] as const;
export type Speed = 0 | (typeof SPEEDS)[number];

export type ToWorker =
  | { type: 'start'; world: Snapshot }
  | { type: 'speed'; speed: Speed }
  /** What the user does to the world, also while it is paused. */
  | { type: 'act'; action: Action }
  /** The brush was lifted, so its stroke is over. */
  | { type: 'lift' }
  /** Asks for a snapshot. */
  | { type: 'save' }
  /** Moves a paused world on by one tick. */
  | { type: 'step' }
  /** Gives an array back, to be used for another frame. */
  | { type: 'recycle'; frame: Int32Array<ArrayBuffer> };

/** A stroke that is still on its way: nobody has agreed to it yet. */
export interface Sketch {
  brush: Brush;
  cells: readonly number[];
}

export type FromWorker =
  | { type: 'world'; width: number; height: number; looks: Uint16Array }
  | { type: 'frame'; frame: Int32Array<ArrayBuffer>; events: WorldEvent[] }
  /** All that are on their way now. Only in a shared world. */
  | { type: 'sketches'; sketches: readonly Sketch[] }
  /** After the frame of the same tick. */
  | { type: 'saved'; world: Snapshot };

/** Runs a world somewhere else, and tells what there is to see. */
export interface Engine {
  send: (message: ToWorker, transfer?: Transferable[]) => void;
  listen: (hear: (message: FromWorker) => void, fail: () => void) => void;
  stop: () => void;
}
