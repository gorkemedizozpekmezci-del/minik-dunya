import { frameLength, lookOf, writeFrame } from '../live/frame.ts';
import type { Sketch, Speed } from '../live/protocol.ts';
import type { World, WorldEvent } from '../sim/index.ts';
import { Follower, type News } from '../together/follower.ts';
import { UNDO_TIME } from '../together/limits.ts';
import { addDeed, forgetNames, type VisitorNote } from '../together/notes.ts';
import { inOrder } from '../together/order.ts';
import { readFromKeeper, type Deed, type Wish } from '../together/protocol.ts';
import { Line, type Wire } from './line.ts';
import { NO_WAIT, Waiting, isDisaster, type Patience } from './patience.ts';
import type { Connection, FromVisit, No, ToVisit, VisitNews } from './protocol.ts';
import { StrokeCollector } from './stroke.ts';

/** Milliseconds between two looks at the clock. A tick is 100. */
const PAUSE = 50;
/** A page that nobody looks at leaves after this time, and comes back when it is seen again. */
export const HIDDEN_TIME = 5 * 60_000;
/** While the picture is frozen, older events are forgotten. */
const MAX_EVENTS = 1000;
/** The place in a frame that tells whether there is something to undo. */
const UNDO_FIELD = 4;

/** What was sent, until the answer can be seen. */
interface Sent {
  isDisaster: boolean;
  sketch: Sketch | null;
  /** After this tick, the real thing is on the screen. */
  tick: number;
}

/** Different for each page that is opened, also for two of the same browser. */
const makePage = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/**
 * Visits the shared world and sends it to the screen, in the same way as `WorldHost` does with a world
 * of this computer. The worker is only a shell around it.
 */
export class VisitHost {
  private line: Line | undefined;
  private follower: Follower | undefined;
  private phase: Connection['phase'] = 'connecting';
  private readonly page = makePage();
  private me = 0;
  private isPaused = false;
  private notes: readonly VisitorNote[] = [];
  private readonly waiting = new Waiting();
  private patience: Patience = NO_WAIT;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private hiding: ReturnType<typeof setTimeout> | undefined;

  private looks = new Uint16Array();
  private spare: Int32Array<ArrayBuffer>[] = [];
  private speed: Speed = 0;
  /** What is on the screen now. */
  private shown: { world: World; tick: number } | undefined;
  private events: WorldEvent[] = [];
  /** The picture is frozen, but the visitor wants to see what came of a stroke. */
  private peekAt = Infinity;

  private stroke: StrokeCollector | undefined;
  /** By the numbers of the wishes. */
  private readonly sent = new Map<number, Sent>();
  /** When the last stroke of this visitor happened, if it can still be taken back. */
  private lastStroke = -Infinity;

  constructor(
    private readonly send: (message: FromVisit, transfer: Transferable[]) => void,
    private readonly connect: (address: string) => Wire,
    private readonly random?: () => number,
  ) {}

  receive(message: ToVisit): void {
    switch (message.type) {
      case 'visit':
        this.visit(message.address, message.name);
        break;
      case 'retry':
        this.begin();
        break;
      case 'hidden':
        this.hide(message.isHidden);
        break;
      case 'speed':
        this.speed = message.speed;
        break;
      case 'act':
        this.act(message.action);
        break;
      case 'lift':
        this.endStroke();
        break;
      case 'recycle':
        if (this.shown && message.frame.length === frameLength(this.shown.world)) {
          this.spare.push(message.frame);
        }
        break;
      case 'start':
      case 'save':
      case 'step':
      // That is the business of the server.
    }
  }

  private tell(news: VisitNews): void {
    this.send({ type: 'news', news }, []);
  }

  private change(connection: Connection): void {
    this.phase = connection.phase;
    this.tell({ kind: 'connection', connection });
  }

  private refuse(reason: No, wait = 0): void {
    this.tell({ kind: 'refused', reason, wait });
  }

  private visit(address: string, name: string): void {
    this.line = new Line(
      () => this.connect(address),
      {
        open: (send) => this.meet(name, send),
        lost: () => {
          this.change({ phase: 'lost' });
          this.forgetSent();
        },
      },
      this.random,
    );
    this.begin();
    this.look();
  }

  private begin(): void {
    this.change({ phase: 'connecting' });
    this.line?.start();
  }

  private meet(name: string, send: (data: string) => void): (data: unknown) => void {
    const follower = new Follower(send, (news) => {
      if (this.follower === follower) this.hear(news);
    });
    this.follower = follower;
    this.stroke = undefined;
    this.lastStroke = -Infinity;
    follower.hello(name, this.page);
    return inOrder(
      (data: unknown) => readFromKeeper(data instanceof ArrayBuffer ? new Uint8Array(data) : data),
      (reading) => {
        if (this.follower === follower) follower.receive(reading, performance.now());
      },
      (error) => {
        console.error(error);
      },
    );
  }

  private hear(news: News): void {
    switch (news.kind) {
      case 'welcome':
        this.me = news.who;
        this.waiting.begin(news.waits, performance.now());
        this.tell({ kind: 'name', name: news.name });
        this.tellNotes(news.notes);
        // If it is still stopped, that comes next.
        this.isPaused = false;
        this.tell({ kind: 'paused', isPaused: false });
        this.change({ phase: 'here' });
        break;
      case 'paused':
        this.isPaused = news.isPaused;
        this.tell(news);
        break;
      case 'people':
        this.tell(news);
        break;
      case 'deed':
        this.hearDeed(news.deed);
        break;
      case 'refused':
        this.hearRefusal(news);
        break;
      case 'ended':
        // Too slow to say hello: that is nobody's fault, and may work the next time.
        if (news.reason === 'silent') break;
        this.leave();
        this.change({ phase: 'over', reason: news.reason });
        break;
      case 'lost':
        // The world is fetched again, and until then it stands still. It knows all that was done.
        this.forgetSent();
    }
  }

  private tellNotes(notes: readonly VisitorNote[]): void {
    // Also on a page that stays open for weeks.
    this.notes = forgetNames(notes, Date.now());
    this.tell({ kind: 'notes', notes: this.notes });
  }

  private hearDeed(deed: Deed): void {
    const isOwn = deed.who === this.me;
    this.waiting.hear(deed, isOwn, performance.now());
    this.tellNotes(addDeed(this.notes, deed, Date.now()));
    if (!isOwn) return;
    const sent = this.sent.get(deed.n);
    if (sent) sent.tick = deed.tick;
    this.hearOwn(deed);
  }

  private hearRefusal({ n, reason, wait }: Extract<News, { kind: 'refused' }>): void {
    const sent = n === null ? undefined : this.sent.get(n);
    if (sent?.isDisaster && reason === 'soon') this.waiting.hearRefusal(wait, performance.now());
    if (n !== null && this.sent.delete(n) && sent?.sketch) this.showSketches();
    this.refuse(reason, wait);
  }

  /** Nobody is going to answer any more. */
  private forgetSent(): void {
    this.sent.clear();
    this.stroke = undefined;
    this.showSketches();
  }

  private showSketches(): void {
    const sketches = [...this.sent.values()].flatMap(({ sketch }) => sketch ?? []);
    if (this.stroke) sketches.push(this.stroke.sketch);
    this.send({ type: 'sketches', sketches }, []);
  }

  private hearOwn({ tick, action }: Deed): void {
    // The weather does not change what can be taken back, but a fire ends it.
    if (action.kind === 'brush') this.lastStroke = action.brush === 'fire' ? -Infinity : tick;
    if (action.kind === 'mend') this.lastStroke = -Infinity;
    this.peekAt = tick;
    this.tell({ kind: 'done' });
  }

  private leave(): void {
    this.line?.stop();
    this.follower = undefined;
    this.forgetSent();
  }

  private hide(isHidden: boolean): void {
    clearTimeout(this.hiding);
    if (!isHidden) {
      if (this.phase === 'away') this.begin();
      return;
    }
    this.hiding = setTimeout(() => {
      if (this.phase === 'over') return;
      this.leave();
      this.change({ phase: 'away' });
    }, HIDDEN_TIME);
  }

  private act(action: Extract<ToVisit, { type: 'act' }>['action']): void {
    if (action.kind === 'brush') {
      if (this.stroke?.id !== action.stroke) this.endStroke();
      if (this.shown) this.stroke ??= new StrokeCollector(this.shown.world, action);
      this.stroke?.add(action.places);
      this.showSketches();
      return;
    }
    this.endStroke();
    // The settings belong to all, and only the server mends.
    if (action.kind === 'settings' || action.kind === 'mend') return;
    this.wish(action);
  }

  private endStroke(): void {
    const { stroke } = this;
    this.stroke = undefined;
    if (!stroke) return;
    if (this.wish(stroke.wish, stroke.sketch) && stroke.isCut) this.refuse('long');
    // It stays until there is an answer, or goes at once.
    this.showSketches();
  }

  private wish(wish: Wish, sketch: Sketch | null = null): boolean {
    const { follower } = this;
    const world = this.phase === 'here' ? follower?.world : undefined;
    if (!follower || !world) {
      this.refuse('offline');
      return false;
    }
    const no = this.isPaused
      ? { reason: 'paused' as const, wait: 0 }
      : this.waiting.judge(wish, world, performance.now());
    if (no) {
      // The keeper would say the same, so it does not have to be asked.
      this.refuse(no.reason, no.wait);
      return false;
    }
    const n = follower.wish(wish);
    if (n === null) {
      this.refuse('offline');
      return false;
    }
    this.sent.set(n, { isDisaster: isDisaster(wish), sketch, tick: Infinity });
    return true;
  }

  /** Looks at the clock again and again, and shows what has changed since the last time. */
  private look(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.look();
    }, PAUSE);
    const { follower, shown } = this;
    if (!follower) return;
    this.events.push(...follower.advance(performance.now()));
    this.events = this.events.slice(-MAX_EVENTS);
    const { world } = follower;
    if (world) this.lookAtPatience(world);
    if (!world || (shown?.world === world && shown.tick === world.tick)) return;
    const isPeek = world.tick > this.peekAt;
    if (shown && this.speed === 0 && !isPeek) return;
    if (isPeek) this.peekAt = Infinity;
    this.show(world);
  }

  private lookAtPatience(world: World): void {
    const now = this.waiting.look(world, performance.now());
    const { weather, disaster, calm } = this.patience;
    if (now.weather === weather && now.disaster === disaster && now.calm === calm) return;
    this.patience = now;
    this.tell({ kind: 'patience', patience: now });
  }

  /** The real thing has taken the place of these. */
  private clearSketches(tick: number): void {
    const before = this.sent.size;
    for (const [n, sent] of this.sent) if (sent.tick < tick) this.sent.delete(n);
    if (this.sent.size < before) this.showSketches();
  }

  private show(world: World): void {
    const { width, height, terrain } = world;
    if (this.looks.length !== terrain.length) {
      this.looks = Uint16Array.from(terrain, (_, at) => lookOf(world, at));
      this.spare = [];
      this.send({ type: 'world', width, height, looks: this.looks }, []);
    }
    this.shown = { world, tick: world.tick };
    const frame = this.spare.pop() ?? new Int32Array(frameLength(world));
    writeFrame(frame, world, this.looks);
    // The strokes of the world are those of all visitors.
    frame[UNDO_FIELD] = world.tick - this.lastStroke <= UNDO_TIME ? 1 : 0;
    const { events } = this;
    this.events = [];
    this.send({ type: 'frame', frame, events }, [frame.buffer]);
    // After the frame, so that there is never nothing at all.
    this.clearSketches(world.tick);
  }
}
