import {
  TICKS_PER_SECOND,
  applyAction,
  brushCells,
  fingerprint,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type Animal,
  type Mend,
  type Snapshot,
  type World,
} from '../sim/index.ts';
import { Bucket } from './bucket.ts';
import type { Level } from './budget.ts';
import { Gate } from './gate.ts';
import type { KeptWorld } from './kept.ts';
import {
  ALL_WISHES,
  DISASTER_PAUSE,
  HELLO_TIME,
  MESSAGES,
  MISTAKES,
  NEWCOMER_TIME,
  RESYNCS,
  UNDO_TIME,
  WEATHER_PAUSE,
  WISHES,
} from './limits.ts';
import { playerName } from './names.ts';
import { addDeed, forgetNames, type VisitorNote } from './notes.ts';
import {
  MAX_CELLS,
  readToKeeper,
  type Farewell,
  type FromKeeper,
  type Refusal,
  type SharedAction,
  type ToKeeper,
  type Wish,
} from './protocol.ts';
import { calmWait, judgeBrush, judgeLand, judgeRemoved, measureLand } from './rules.ts';

/** A stroke that can be taken back: what was there before, and what came instead. */
interface Done {
  seq: number;
  tick: number;
  cells: { at: number; kind: number; plants: number; after: number }[];
  placed: readonly number[];
  removed: readonly Animal[];
}

interface Visitor {
  from: string;
  /** Empty until the visitor has said hello. */
  name: string;
  /** The page that the visitor looks at. It is never told to anyone. */
  page: string | undefined;
  /** When the visitor has come, and later, when the hello came. */
  since: number;
  /** The last wish that was heard. */
  n: number;
  last: Done | null;
  messages: Bucket;
  mistakes: Bucket;
  resyncs: Bucket;
  wishes: Bucket;
}

/** Why not, and in how many milliseconds it may be otherwise. */
interface No {
  reason: Refusal;
  wait: number;
}
const no = (reason: Refusal, wait = 0): No => ({ reason, wait });

interface Yes {
  action: SharedAction;
  count: number;
  undoes: number | null;
}

/** After a longer break, the world goes on from where it was, instead of hurrying after the time. */
const MAX_CATCH_UP = 20 * TICKS_PER_SECOND;
const TICK = 1000 / TICKS_PER_SECOND;

/**
 * Keeps a world that many look at. It decides what happens and when, and tells it to all. It knows no
 * network, no clock and no storage: the server is only a shell around it.
 *
 * `send` has to deliver the messages for a visitor in this order. After a `bye`, the visitor is gone,
 * and the shell closes the connection.
 */
export class Keeper {
  private world: World;
  private seq: number;
  private notes: readonly VisitorNote[];
  private nextDisaster: number;
  private nextWeather: number;
  private isPaused: boolean;
  private level: Level = 'open';
  private readonly gate = new Gate();
  private readonly visitors = new Map<number, Visitor>();
  private readonly allWishes = new Bucket(ALL_WISHES, 0);
  private nextVisitor = 1;
  /** When the last tick was due. */
  private at = 0;

  constructor(
    kept: KeptWorld,
    private readonly send: (to: number, message: FromKeeper) => void,
  ) {
    this.world = this.restore(kept.world);
    this.seq = kept.seq;
    this.notes = kept.notes;
    this.nextDisaster = kept.nextDisaster;
    this.nextWeather = kept.nextWeather;
    this.isPaused = kept.isPaused;
  }

  /** How many have said hello. */
  get people(): number {
    return [...this.visitors.values()].filter(({ name }) => name !== '').length;
  }

  /** How often something has changed, so that the shell knows when to save. */
  get deeds(): number {
    return this.seq;
  }

  save(now: number): KeptWorld {
    this.notes = forgetNames(this.notes, now);
    const { seq, notes, nextDisaster, nextWeather, isPaused } = this;
    const world = takeSnapshot(this.world);
    return { world, seq, notes, nextDisaster, nextWeather, isPaused };
  }

  /**
   * Someone has connected, from an address. Returns the number for all that is about this visitor, or
   * why nobody can come in now.
   */
  join(from: string, now: number): number | Farewell {
    const reason = this.level === 'closed' ? 'quota' : this.gate.enter(from, now);
    if (reason) return reason;
    const who = this.nextVisitor++;
    this.visitors.set(who, {
      from,
      name: '',
      page: undefined,
      since: now,
      n: 0,
      last: null,
      messages: new Bucket(MESSAGES, now),
      mistakes: new Bucket(MISTAKES, now),
      resyncs: new Bucket(RESYNCS, now),
      wishes: new Bucket(WISHES, now),
    });
    return who;
  }

  leave(who: number, now: number): void {
    const visitor = this.visitors.get(who);
    if (!visitor) return;
    this.advance(now);
    this.visitors.delete(who);
    this.gate.leave(visitor.from);
  }

  receive(who: number, data: unknown, now: number): void {
    const visitor = this.visitors.get(who);
    if (!visitor) return;
    if (!visitor.messages.take(now)) {
      this.expel(who, visitor, 'flood', now);
      return;
    }
    const heard = readToKeeper(data);
    const isNew = visitor.name === '';
    if (!heard.ok && heard.problem === 'older') this.dismiss(who, 'outdated', now);
    else if (!heard.ok && heard.problem === 'newer') this.dismiss(who, 'ahead', now);
    else if (!heard.ok || (heard.value.type === 'hello') !== isNew) {
      // No page would ever say that.
      if (isNew || !visitor.mistakes.take(now)) this.expel(who, visitor, 'broken', now);
      else this.refuse(who, null, no('broken'));
    } else if (heard.value.type === 'hello') this.greet(who, visitor, heard.value, now);
    else if (heard.value.type === 'resync') {
      if (visitor.resyncs.take(now)) this.welcome(who, visitor, now);
      else this.expel(who, visitor, 'flood', now);
    } else if (heard.value.n > visitor.n) {
      visitor.n = heard.value.n;
      this.fulfil(who, visitor, heard.value.wish, now);
    }
  }

  /** Lets those go who have connected, but never said hello. */
  dismissSilent(now: number): void {
    for (const [who, { name, since }] of this.visitors) {
      if (name === '' && now - since >= HELLO_TIME) this.dismiss(who, 'silent', now);
    }
  }

  /** Moves the world on to this moment. It stands still while nobody looks at it. */
  advance(now: number): void {
    const ticks = Math.floor((now - this.at) / TICK);
    if (this.isPaused || this.people === 0 || ticks < 0 || ticks > MAX_CATCH_UP) this.at = now;
    else this.at += ticks * TICK;
    if (this.isPaused || this.people === 0) return;
    for (let i = Math.min(ticks, MAX_CATCH_UP); i > 0; i--) stepWorld(this.world);
  }

  /** Tells all visitors where the world is, and what it looks like. */
  beat(now: number): void {
    this.dismissSilent(now);
    this.advance(now);
    const { tick } = this.world;
    this.tellAll({
      type: 'beat',
      seq: this.seq,
      tick,
      print: fingerprint(this.world),
      people: this.people,
      isPaused: this.isPaused,
    });
  }

  /** How much can still be used today. */
  limit(level: Level, now: number): void {
    this.level = level;
    if (level !== 'closed') return;
    this.advance(now);
    for (const who of [...this.visitors.keys()]) this.dismiss(who, 'quota', now);
  }

  /** For the owner: the world stands still, and nobody can change it. */
  pause(isPaused: boolean, now: number): void {
    this.advance(now);
    this.isPaused = isPaused;
    // All should stop at the same place, and not run ahead until the next beat.
    this.beat(now);
  }

  /** For the owner: goes on from another time. */
  replace(world: Snapshot, now: number): void {
    this.world = this.restore(world);
    this.at = now;
    this.seq++;
    this.nextDisaster = 0;
    this.nextWeather = 0;
    for (const visitor of this.visitors.values()) visitor.last = null;
    this.welcomeAll(now);
  }

  /** For the owner: nobody can read any more who did what. */
  clearNotes(now: number): void {
    this.notes = [];
    // They should also disappear where they can be seen now.
    this.welcomeAll(now);
  }

  private restore(snapshot: Snapshot): World {
    const world = restoreWorld(snapshot);
    // A log of all actions would only grow.
    world.interventions = null;
    return world;
  }

  private tellAll(message: FromKeeper): void {
    for (const [who, { name }] of this.visitors) if (name !== '') this.send(who, message);
  }

  private welcomeAll(now: number): void {
    for (const [who, visitor] of this.visitors) {
      if (visitor.name !== '') this.welcome(who, visitor, now);
    }
  }

  private refuse(who: number, n: number | null, { reason, wait }: No): void {
    this.send(who, { type: 'refused', n, reason, wait: Math.ceil(wait / 1000) });
  }

  private dismiss(who: number, reason: Farewell, now: number): void {
    this.leave(who, now);
    this.send(who, { type: 'bye', reason });
  }

  /** Also keeps out all others from there for a while. */
  private expel(who: number, { from }: Visitor, reason: Farewell, now: number): void {
    this.gate.ban(from, now);
    this.dismiss(who, reason, now);
  }

  private greet(
    who: number,
    visitor: Visitor,
    hello: ToKeeper & { type: 'hello' },
    now: number,
  ): void {
    const { page } = hello;
    for (const [other, { page: before }] of this.visitors) {
      // The same page again. Nobody is at the other end of its old connection any more.
      if (page && page === before) this.dismiss(other, 'silent', now);
    }
    const taken = [...this.visitors.values()].map(({ name }) => name);
    const naming = playerName(hello.name, taken);
    if (!naming.ok) {
      this.dismiss(who, naming.reason, now);
      return;
    }
    // As long as nobody was there, no time has passed.
    this.advance(now);
    visitor.name = naming.name;
    visitor.page = page;
    visitor.since = now;
    this.welcome(who, visitor, now);
  }

  private welcome(who: number, visitor: Visitor, now: number): void {
    this.advance(now);
    // Nobody may have been here for a long time, and then nothing was forgotten either.
    this.notes = forgetNames(this.notes, now);
    const { name } = visitor;
    const { seq, people, isPaused, notes } = this;
    const waits = {
      weather: this.nextWeather,
      disaster: this.nextDisaster,
      own: Math.ceil(this.ownDisasterWait(visitor, now)),
    };
    const world = takeSnapshot(this.world);
    this.send(who, { type: 'welcome', who, name, seq, people, isPaused, notes, waits, world });
  }

  private fulfil(who: number, visitor: Visitor, wish: Wish, now: number): void {
    this.advance(now);
    const result = this.consider(visitor, wish, now);
    if ('reason' in result) {
      this.refuse(who, visitor.n, result);
      return;
    }
    this.seq++;
    const { seq } = this;
    const { tick } = this.world;
    const { name, n } = visitor;
    const deed = { type: 'deed', seq, tick, who, name, n, ...result } as const;
    this.notes = addDeed(this.notes, deed, now);
    this.tellAll(deed);
  }

  /** Does it, or tells why not. Then the world is as before. */
  private consider(visitor: Visitor, wish: Wish, now: number): Yes | No {
    if (this.isPaused) return no('paused');
    if (this.level !== 'open') return no('quota');
    const wait = visitor.wishes.wait(now);
    if (wait > 0) return no('busy', wait);
    visitor.wishes.take(now);
    if (!this.allWishes.take(now)) return no('crowded', this.allWishes.wait(now));

    if (wish.kind === 'brush') return this.draw(visitor, wish, now);
    if (wish.kind === 'undo') return this.undo(visitor);
    return this.command(visitor, wish, now);
  }

  /** Weather and disasters are for all, so they need more patience. */
  private command(
    visitor: Visitor,
    wish: Wish & { kind: 'weather' | 'disaster' | 'calm' },
    now: number,
  ): Yes | No {
    const { world } = this;
    if (wish.kind === 'calm') {
      if (!world.disaster) return no('nothing');
      const wait = calmWait(world);
      if (wait > 0) return no('soon', wait * TICK);
    } else if (wish.kind === 'weather') {
      if (wish.weather === world.weather) return no('nothing');
      // Another weather also ends a blizzard.
      const wait = Math.max(
        world.disaster?.kind === 'blizzard' ? calmWait(world) : 0,
        this.nextWeather - world.tick,
      );
      if (wait > 0) return no('soon', wait * TICK);
    } else if (wish.at >= world.terrain.length) return no('broken');
    const isDisaster =
      wish.kind === 'disaster' || (wish.kind === 'weather' && wish.weather === 'drought');
    if (isDisaster) {
      const wait = this.disasterWait(visitor, now);
      if (wait > 0) return no('soon', wait);
      this.countDisaster(visitor, now);
    }
    if (wish.kind === 'weather') this.nextWeather = world.tick + WEATHER_PAUSE;
    applyAction(world, wish);
    return { action: wish, count: 0, undoes: null };
  }

  /** How long this visitor has to wait, whatever all others do. */
  private ownDisasterWait({ from, since }: Visitor, now: number): number {
    return Math.max(0, this.gate.disasterWait(from, now), since + NEWCOMER_TIME - now);
  }

  private disasterWait(visitor: Visitor, now: number): number {
    const { disaster, tick } = this.world;
    return Math.max(
      (this.nextDisaster - tick) * TICK,
      disaster ? (disaster.until - tick) * TICK : 0,
      this.ownDisasterWait(visitor, now),
    );
  }

  private countDisaster({ from }: Visitor, now: number): void {
    this.nextDisaster = this.world.tick + DISASTER_PAUSE;
    this.gate.countDisaster(from, now);
  }

  private draw(visitor: Visitor, wish: Wish & { kind: 'brush' }, now: number): Yes | No {
    const { world } = this;
    const { brush, size, places } = wish;
    if (places.some((at) => at >= world.terrain.length)) return no('broken');
    if (new Set(places.flatMap((at) => brushCells(world, at, size))).size > MAX_CELLS) {
      return no('large');
    }
    const against = judgeBrush(world, wish);
    if (against) return no(against);
    const wait = brush === 'fire' ? this.disasterWait(visitor, now) : 0;
    if (wait > 0) return no('soon', wait);

    const seq = this.seq + 1;
    const action: SharedAction = { kind: 'brush', brush, size, stroke: seq, places };
    const before = takeSnapshot(world);
    applyAction(world, action);
    const stroke = world.strokes.at(-1);
    const refusal =
      stroke?.id !== seq
        ? 'nothing'
        : (judgeRemoved(world, stroke) ??
          judgeLand(measureLand(before), measureLand(world), world.terrain.length));
    if (!stroke || refusal) {
      // Nobody else hears of it, so not even a trace of it may stay.
      this.world = this.restore(before);
      return no(refusal ?? 'nothing');
    }

    const { cells, placed, removed, fire } = stroke;
    // Like a disaster, a fire cannot be taken back: what is burnt is burnt.
    if (fire) this.countDisaster(visitor, now);
    visitor.last = fire
      ? null
      : {
          seq,
          tick: world.tick,
          cells: Array.from(cells, ([at, { kind, plants }]) => ({
            at,
            kind,
            plants,
            after: world.terrain[at] as number,
          })),
          placed: [...placed],
          removed: removed.map((animal) => ({ ...animal })),
        };
    const count = fire ? places.length : cells.size + placed.length + removed.length;
    return { action, count, undoes: null };
  }

  private undo(visitor: Visitor): Yes | No {
    const { last } = visitor;
    const action = last && takeBack(this.world, last);
    if (!action) return no('nothing');
    // The land was like that before, so there is nothing to judge.
    applyAction(this.world, action);
    visitor.last = null;
    const count = action.cells.length + action.taken.length + action.returned.length;
    return { action, count, undoes: last.seq };
  }
}

/** What is still as the stroke has left it, or `null` if there is nothing, or if it is too late. */
function takeBack(world: World, { tick, cells, placed, removed }: Done): Mend | null {
  if (world.tick - tick > UNDO_TIME) return null;
  const action: Mend = {
    kind: 'mend',
    cells: cells
      .filter(({ at, kind, after }) => after !== kind && world.terrain[at] === after)
      .map(({ at, kind, plants }) => ({ at, kind, plants })),
    taken: placed.filter((id) => world.byId.has(id)),
    returned: removed,
  };
  return action.cells.length + action.taken.length + removed.length > 0 ? action : null;
}
