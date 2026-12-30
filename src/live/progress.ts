import type { Snapshot } from '../sim/index.ts';
import type { ChronicleState } from './chronicle.ts';
import type { HistoryState } from './history.ts';

/** How far a world has come. */
export interface Progress {
  world: Snapshot;
  chronicle: ChronicleState;
  history: HistoryState;
}
