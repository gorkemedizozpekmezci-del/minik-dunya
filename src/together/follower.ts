import type { Reading } from '../share/schema.ts';
import { ENGINE_VERSION, type World, type WorldEvent } from '../sim/index.ts';
import { Pace } from './pace.ts';
import type { VisitorNote } from './notes.ts';
import {
  PROTOCOL_VERSION,
  writeToKeeper,
  type Beat,
  type Deed,
  type Farewell,
  type FromKeeper,
  type Refusal,
  type Waits,
  type Welcome,
  type Wish,
} from './protocol.ts';
import { Timeline } from './timeline.ts';

/** What a visitor should know, besides the world itself. */
export type News =
  | {
      kind: 'welcome';
      who: number;
      name: string;
      notes: readonly VisitorNote[];
      waits: Waits;
    }
  | { kind: 'people'; count: number }
  | { kind: 'deed'; deed: Deed }
  /** The owner has stopped the world, or lets it go on. */
  | { kind: 'paused'; isPaused: boolean }
  /** It may work in so many seconds. */
  | { kind: 'refused'; n: number | null; reason: Refusal; wait: number }
  /** The world has to be fetched again. It stands still until then. */
  | { kind: 'lost' }
  /** It is over. `apart` means that the worlds did not stay the same, again and again. */
  | { kind: 'ended'; reason: Farewell | 'apart' };

/** So often in a row, the world is fetched again. */
const MAX_LOSSES = 3;
/** So many ticks are made up for at once, and not more in one go than these. */
const MAX_BEHIND = 300;
const MAX_STEPS = 20;

/**
 * Looks at a shared world. It computes the same world as the keeper, from the same deeds after the same
 * ticks. Like the keeper, it knows neither the network nor the clock.
 */
export class Follower {
  private timeline: Timeline | undefined;
  private pace: Pace | undefined;
  private seq = 0;
  private n = 0;
  private losses = 0;
  private isPaused = false;
  private isOver = false;

  constructor(
    private readonly send: (data: string) => void,
    private readonly tell: (news: News) => void,
  ) {}

  /** The world as it is to be seen, if there is one. It is another object after going back. */
  get world(): World | undefined {
    return this.timeline?.world;
  }

  /** How often this visitor had to go back in time. */
  get returns(): number {
    return this.timeline?.returns ?? 0;
  }

  /** `page` is the same for all connections of a page. */
  hello(name: string, page?: string): void {
    this.send(
      writeToKeeper({
        ...{ type: 'hello', protocol: PROTOCOL_VERSION, engine: ENGINE_VERSION, name },
        ...(page && { page }),
      }),
    );
  }

  /** Returns the number that the answer will have, or `null` if there is nobody to ask. */
  wish(wish: Wish): number | null {
    if (!this.pace || this.isOver) return null;
    this.n++;
    this.send(writeToKeeper({ type: 'act', n: this.n, wish }));
    return this.n;
  }

  receive(reading: Reading<FromKeeper>, now: number): void {
    if (this.isOver) return;
    if (!reading.ok) {
      this.lose();
      return;
    }
    const message = reading.value;
    switch (message.type) {
      case 'welcome':
        this.start(message, now);
        break;
      case 'deed':
        this.hearDeed(message, now);
        break;
      case 'beat':
        this.hearBeat(message, now);
        break;
      case 'refused': {
        const { n, reason, wait } = message;
        this.tell({ kind: 'refused', n, reason, wait });
        break;
      }
      case 'bye':
        this.end(message.reason);
    }
  }

  /** Moves the world on to this moment. Returns what has happened in it since then. */
  advance(now: number): WorldEvent[] {
    const { timeline, pace } = this;
    if (!timeline || !pace) return [];
    const due = pace.advance(now);
    if (due - timeline.world.tick > MAX_BEHIND) {
      // Nobody wants to wait for that, so it goes on from now. This is nobody's mistake.
      this.fetch();
      return [];
    }
    const events = timeline.settle();
    for (let i = 0; i < MAX_STEPS && timeline.world.tick < due; i++) {
      events.push(...timeline.step());
    }
    if (timeline.isApart) this.lose();
    else if (timeline.agreed > 0) this.losses = 0;
    return events;
  }

  private start(welcome: Welcome, now: number): void {
    const { who, name, seq, people, isPaused, notes, waits, world } = welcome;
    this.timeline = new Timeline(world);
    this.pace = new Pace(world.tick, now);
    this.seq = seq;
    this.tell({ kind: 'welcome', who, name, notes, waits });
    this.tell({ kind: 'people', count: people });
    this.hearPause(isPaused);
    if (isPaused) this.pace.hold(world.tick, now);
  }

  private hearDeed(deed: Deed, now: number): void {
    const { timeline, pace } = this;
    // Whatever comes before the next welcome is already in that world. So is what comes twice.
    if (!timeline || !pace || deed.seq <= this.seq) return;
    if (deed.seq > this.seq + 1 || deed.tick < timeline.heard) {
      this.lose();
      return;
    }
    this.seq = deed.seq;
    timeline.add({ kind: 'deed', tick: deed.tick, action: deed.action });
    pace.hear(deed.tick, now);
    this.tell({ kind: 'deed', deed });
  }

  private hearPause(isPaused: boolean): void {
    if (this.isPaused === isPaused) return;
    this.isPaused = isPaused;
    this.tell({ kind: 'paused', isPaused });
  }

  private hearBeat({ seq, tick, print, people, isPaused }: Beat, now: number): void {
    const { timeline, pace } = this;
    if (!timeline || !pace || seq < this.seq || tick < timeline.heard) return;
    if (seq > this.seq) {
      this.lose();
      return;
    }
    timeline.add({ kind: 'check', tick, print });
    if (isPaused) pace.hold(tick, now);
    else pace.hear(tick, now);
    this.tell({ kind: 'people', count: people });
    this.hearPause(isPaused);
  }

  /** Something is missing or wrong. It is no use to go on with this world. */
  private lose(): void {
    this.losses++;
    if (this.losses > MAX_LOSSES) {
      this.end('apart');
      return;
    }
    this.fetch();
  }

  private fetch(): void {
    this.pace = undefined;
    this.tell({ kind: 'lost' });
    this.send(writeToKeeper({ type: 'resync' }));
  }

  private end(reason: Farewell | 'apart'): void {
    this.isOver = true;
    this.pace = undefined;
    this.tell({ kind: 'ended', reason });
  }
}
