import {
  applyAction,
  fingerprint,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type Snapshot,
  type World,
  type WorldEvent,
} from '../sim/index.ts';
import type { SharedAction } from './protocol.ts';

/** What the keeper has told about a tick. */
export type Item =
  | { kind: 'deed'; tick: number; action: SharedAction }
  /** What the world looks like after all that was told before. */
  | { kind: 'check'; tick: number; print: string };

/** A way back. All items before `next` are already in it. */
interface Mark {
  next: number;
  snapshot: Snapshot;
}

/** Ticks between two ways back. */
const MARK_PAUSE = 20;

/**
 * A world that goes on before all is known that happens in it. When something turns out to have
 * happened already, it goes back to that time and comes again, so that it is always as if it had been
 * known from the beginning.
 *
 * Whatever is told is never older than what was told before, so there always is a way back.
 */
export class Timeline {
  /** Another one after each way back. */
  world: World;
  /** Whether it was not the same world as that of the keeper. */
  isApart = false;
  /** How often it was the same. */
  agreed = 0;
  /** How often it had to go back. */
  returns = 0;
  /** The newest tick that the keeper has told something about. */
  heard: number;
  private items: Item[] = [];
  /** How many items are already forgotten. Items are counted from the first one ever. */
  private forgotten = 0;
  private next = 0;
  private marks: Mark[];
  private backTo = Infinity;
  /** What happened up to here has already been reported. */
  private reportedTick: number;
  private reportedItems = 0;

  constructor(snapshot: Snapshot) {
    this.world = this.restore(snapshot);
    this.heard = snapshot.tick;
    this.reportedTick = snapshot.tick;
    this.marks = [{ next: 0, snapshot }];
  }

  /** Tells whether it comes too late, and the world will have to go back. */
  add(item: Item): boolean {
    this.items.push(item);
    this.heard = item.tick;
    const isLate = item.tick < this.world.tick;
    if (isLate) this.backTo = Math.min(this.backTo, item.tick);
    const oldest = this.marks.findLastIndex(
      ({ snapshot }) => snapshot.tick <= Math.min(this.backTo, this.heard),
    );
    this.marks.splice(0, oldest);
    const known = (this.marks[0] as Mark).next - this.forgotten;
    this.items.splice(0, known);
    this.forgotten += known;
    return isLate;
  }

  /** Does what is due by now. Returns what has happened that was not reported before. */
  settle(): WorldEvent[] {
    const events: WorldEvent[] = [];
    if (this.backTo < Infinity) {
      const { tick } = this.world;
      const last = this.marks.findLastIndex(({ snapshot }) => snapshot.tick <= this.backTo);
      const { next, snapshot } = this.marks[last] as Mark;
      this.marks.splice(last + 1);
      this.world = this.restore(snapshot);
      this.next = next;
      this.backTo = Infinity;
      this.returns++;
      while (this.world.tick < tick) {
        this.catchUp(events);
        this.move(events);
      }
    }
    this.catchUp(events);
    return events;
  }

  /** Moves on by one tick. */
  step(): WorldEvent[] {
    const events = this.settle();
    this.move(events);
    this.catchUp(events);
    return events;
  }

  private restore(snapshot: Snapshot): World {
    const world = restoreWorld(snapshot);
    world.interventions = null;
    return world;
  }

  private move(events: WorldEvent[]): void {
    const { world } = this;
    stepWorld(world);
    if (world.tick > this.reportedTick) {
      this.reportedTick = world.tick;
      events.push(...world.events);
    }
    if (world.tick % MARK_PAUSE === 0) {
      this.marks.push({ next: this.next, snapshot: takeSnapshot(world) });
    }
  }

  private catchUp(events: WorldEvent[]): void {
    const { world } = this;
    for (;;) {
      const item = this.items[this.next - this.forgotten];
      if (item?.tick !== world.tick) return;
      this.next++;
      if (item.kind === 'deed') {
        applyAction(world, item.action);
        if (this.next > this.reportedItems) events.push(...world.events);
      } else if (fingerprint(world) === item.print) this.agreed++;
      else this.isApart = true;
      this.reportedItems = Math.max(this.reportedItems, this.next);
    }
  }
}
