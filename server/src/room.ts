import { createWorld, takeSnapshot } from '../../src/sim/index.ts';
import { Bucket } from '../../src/together/bucket.ts';
import { Budget } from '../../src/together/budget.ts';
import { Keeper } from '../../src/together/keeper.ts';
import { newKept, writeKept, type KeptWorld } from '../../src/together/kept.ts';
import { HELLO_TIME } from '../../src/together/limits.ts';
import { inOrder } from '../../src/together/order.ts';
import { writeFromKeeper, type FromKeeper } from '../../src/together/protocol.ts';
import { readyWorld } from '../../src/worlds/index.ts';
import { sourceOf } from './address.ts';
import { makeSockets, switchTo, type Env, type ObjectState, type Socket } from './cloudflare.ts';
import { MIN_KEY, isKey, keyOf, readCommand, type OwnerCommand } from './owner.ts';
import { BEFORE_BACK, slotsDue } from './points.ts';
import { Store } from './store.ts';

/** The world moves on, tells where it is and is saved once in so many milliseconds. */
const BEAT = 8000;
/** What has changed is saved after this time, together with all that comes in between. */
const SAVE_PAUSE = 2000;
/** From one address, so many wrong keys can be tried, and then one in so much time. */
const WRONG_KEYS = { most: 5, pause: 120_000 };
const MAX_ADDRESSES = 1000;

/** Safe points stay for a week, and names should not stay for another one because of that. */
const withoutNames = (kept: KeptWorld): KeptWorld => ({
  ...kept,
  notes: kept.notes.map((note) => ({ ...note, name: '' })),
});

interface Connection {
  socket: Socket;
  tell: (message: FromKeeper) => void;
}

/**
 * The one world that belongs to all, as a Durable Object: there is only one of it in the whole network.
 * It is a shell around the keeper, and brings it the network, the clock and the storage.
 */
export class SharedWorld {
  private readonly store: Store;
  private budget!: Budget;
  private keeper!: Keeper;
  private readonly connections = new Map<number, Connection>();
  private readonly numbers = new Map<Socket, number>();
  private readonly wrongKeys = new Map<string, Bucket>();
  private savedDeeds = 0;
  private lastPoint = 0;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private saving: Promise<void> = Promise.resolve();
  private isBeating = false;
  /** Up to when the time that it was awake has been counted. */
  private countedUntil = 0;
  /** All get the same message, so it is only written once. */
  private written: { message: FromKeeper; data: ReturnType<typeof writeFromKeeper> } | undefined;

  constructor(
    private readonly state: ObjectState,
    private readonly env: Env,
  ) {
    this.store = new Store(state.storage.sql);
    void state.blockConcurrencyWhile(() => this.open());
  }

  async fetch(request: Request): Promise<Response> {
    const from = sourceOf(request.headers.get('CF-Connecting-IP'));
    const { pathname } = new URL(request.url);
    return pathname === '/owner' ? await this.obey(request, from) : this.connect(from);
  }

  webSocketMessage(socket: Socket, data: unknown): void {
    const who = this.numbers.get(socket);
    if (who === undefined) return;
    this.carefully((now) => {
      this.budget.add(now, { messages: 1 });
      this.keeper.receive(who, data, now);
    });
  }

  async webSocketClose(socket: Socket): Promise<void> {
    const who = this.numbers.get(socket);
    if (who !== undefined) this.forget(who);
    close(socket, 1000, '');
    await this.saving;
  }

  async webSocketError(socket: Socket): Promise<void> {
    await this.webSocketClose(socket);
  }

  async alarm(): Promise<void> {
    this.isBeating = false;
    this.carefully((now) => {
      this.budget.add(now, { requests: 1 });
      this.keeper.beat(now);
      if (this.keeper.people > 0) this.save();
    });
    await this.saving;
  }

  private async open(): Promise<void> {
    const now = Date.now();
    this.budget = new Budget(this.store.usage(now));
    const kept =
      (await this.store.load(now)) ??
      newKept(takeSnapshot(createWorld(readyWorld('wilds', now % 1_000_000))));
    this.keeper = new Keeper(kept, (to, message) => this.connections.get(to)?.tell(message));
    this.savedDeeds = this.keeper.deeds;
    this.lastPoint = this.store.points().find(({ slot }) => slot < BEFORE_BACK)?.time ?? 0;
    // Nobody here knows any more who they are. Their pages connect again by themselves.
    for (const socket of this.state.getWebSockets()) close(socket, 1012, 'restart');
  }

  /** If something goes wrong in the middle of a change, the world goes on from what was saved. */
  private carefully(work: (now: number) => void): void {
    try {
      const now = Date.now();
      work(now);
      this.tidy(now);
    } catch (error) {
      console.error(error);
      this.state.abort('The world goes on from what was saved.');
    }
  }

  /** After anything that has happened: counts it, saves it soon, and sees to the next beat. */
  private tidy(now: number): void {
    const isAwake = this.keeper.people > 0;
    if (this.countedUntil > 0) {
      const seconds = Math.min(2 * BEAT, Math.max(0, now - this.countedUntil)) / 1000;
      this.budget.add(now, { seconds });
    }
    this.countedUntil = isAwake ? now : 0;
    this.keeper.limit(this.budget.level(now), now);
    if (this.keeper.deeds !== this.savedDeeds) {
      this.saveTimer ??= setTimeout(() => {
        this.save();
      }, SAVE_PAUSE);
    }
    if (!isAwake || this.isBeating) return;
    this.isBeating = true;
    this.budget.add(now, { rows: 1 });
    void this.state.storage.setAlarm(now + BEAT);
  }

  private save(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    const now = Date.now();
    const kept = this.keeper.save(now);
    this.savedDeeds = this.keeper.deeds;
    const slots = slotsDue(this.lastPoint, now);
    this.lastPoint = now;
    this.saving = this.saving.then(async () => {
      try {
        const data = await writeKept(kept);
        this.budget.add(now, { rows: 1 + slots.length });
        this.store.save(data, this.budget.save());
        if (slots.length === 0) return;
        const point = await writeKept(withoutNames(kept));
        for (const slot of slots) this.store.savePoint(slot, now, point);
      } catch (error) {
        // The next one may work again. Until then, nobody notices.
        console.error(error);
      }
    });
  }

  private connect(from: string): Response {
    const [client, server] = makeSockets();
    const now = Date.now();
    this.budget.add(now, { requests: 1 });
    // Nobody may have been here since the day before, when all was used up.
    this.keeper.limit(this.budget.level(now), now);
    const who = this.keeper.join(from, now);
    if (typeof who === 'string') {
      // The page cannot read any other answer, so it is let in to hear why it is not let in.
      server.accept();
      server.send(JSON.stringify({ type: 'bye', reason: who } satisfies FromKeeper));
      server.close(1000, who);
      return switchTo(client);
    }
    this.state.acceptWebSocket(server);
    this.numbers.set(server, who);
    this.connections.set(who, { socket: server, tell: this.makeLine(who, server) });
    setTimeout(() => {
      this.carefully((later) => {
        this.keeper.dismissSilent(later);
      });
    }, HELLO_TIME + 50);
    return switchTo(client);
  }

  private makeLine(who: number, socket: Socket): (message: FromKeeper) => void {
    return inOrder(
      async (message: FromKeeper) => ({ message, data: await this.write(message) }),
      ({ message, data }) => {
        socket.send(data);
        if (message.type !== 'bye') return;
        close(socket, 1000, message.reason);
        this.forget(who);
      },
      () => {
        // It has closed just before. If not, a page that misses something should rather connect again.
        this.forget(who);
        close(socket, 1011, 'broken');
      },
    );
  }

  private write(message: FromKeeper): ReturnType<typeof writeFromKeeper> {
    if (this.written?.message !== message) {
      this.written = { message, data: writeFromKeeper(message) };
    }
    return this.written.data;
  }

  private forget(who: number): void {
    const connection = this.connections.get(who);
    if (!connection) return;
    this.connections.delete(who);
    this.numbers.delete(connection.socket);
    this.carefully((now) => {
      const before = this.keeper.people;
      this.keeper.leave(who, now);
      // Nothing is going to happen any more, so this is how it stays.
      if (before > 0 && this.keeper.people === 0) this.save();
    });
  }

  private async obey(request: Request, from: string): Promise<Response> {
    const key = this.env.OWNER_KEY ?? '';
    if (key.length < MIN_KEY)
      return new Response('There is no key for the owner.', { status: 503 });
    const now = Date.now();
    this.forgetKeys(now);
    const wrong = this.wrongKeys.get(from) ?? new Bucket(WRONG_KEYS, now);
    this.wrongKeys.set(from, wrong);
    if (wrong.wait(now) > 0) return new Response('Too many wrong keys.', { status: 429 });
    // Counted before it is compared, so that many at once do not help either.
    wrong.take(now);
    if (!(await isKey(keyOf(request.headers.get('Authorization')), key))) {
      return new Response('This is not the key.', { status: 401 });
    }
    this.wrongKeys.delete(from);
    const command = readCommand(await request.text());
    if (!command) return new Response('This is not a command.', { status: 400 });
    return await this.command(command);
  }

  /** Never forgets someone who still has to wait, unless there are far too many. */
  private forgetKeys(now: number): void {
    if (this.wrongKeys.size < MAX_ADDRESSES) return;
    for (const [from, bucket] of this.wrongKeys)
      if (bucket.isFull(now)) this.wrongKeys.delete(from);
    const [oldest] = this.wrongKeys.keys();
    if (this.wrongKeys.size >= MAX_ADDRESSES && oldest) this.wrongKeys.delete(oldest);
  }

  private async command(command: OwnerCommand): Promise<Response> {
    const now = Date.now();
    this.keeper.advance(now);
    if (command.command === 'back') {
      const point = await this.store.readPoint(command.time);
      if (!point) return new Response('There is no such point.', { status: 404 });
      this.store.savePoint(BEFORE_BACK, now, await writeKept(withoutNames(this.keeper.save(now))));
      this.keeper.replace(point.world, now);
    } else if (command.command === 'clear-notes') this.keeper.clearNotes(now);
    else if (command.command !== 'status') this.keeper.pause(command.command === 'pause', now);
    if (command.command !== 'status') {
      this.save();
      await this.saving;
    }
    const { world, seq, isPaused, notes } = this.keeper.save(now);
    // The same moment can be that of an hour and that of a day.
    const times = [...new Set(this.store.points().map(({ time }) => time))];
    return Response.json({
      people: this.keeper.people,
      tick: world.tick,
      animals: world.animals.length,
      deeds: seq,
      notes: notes.length,
      isPaused,
      usedToday: `${this.budget.percent(now).toFixed(1)} %`,
      points: times.map((time) => ({ time, date: new Date(time).toISOString() })),
    });
  }
}

/** The other side may already be gone. */
function close(socket: Socket, code: number, reason: string): void {
  try {
    socket.close(code, reason);
  } catch {
    // Then there is nothing left to close.
  }
}
