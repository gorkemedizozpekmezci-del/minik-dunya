// A hundred visitors at once, and then some who mean no good, on the server of this computer:
//
//   npm run server
//   npm run test:load
//
// Never on the real one: that would use up its day. It takes about a minute.
import { randomBytes } from 'node:crypto';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { fingerprint } from '../../src/sim/index.ts';
import { Follower, type News } from '../../src/together/follower.ts';
import { MAX_VISITORS } from '../../src/together/limits.ts';
import { inOrder } from '../../src/together/order.ts';
import { readFromKeeper, type Wish } from '../../src/together/protocol.ts';

const HOST = `localhost:${process.env['PORT'] ?? 4175}`;
const AGENT = { 'User-Agent': 'load' };
/** These see the whole world. For all others, a hundred worlds would be too much for one computer. */
const WATCHERS = 4;

const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
const control = async (what: string) =>
  Number(await (await fetch(`http://${HOST}/test/${what}`, { headers: AGENT })).text());
/** Not known to the types, but Node can send headers with it. */
const NodeSocket = WebSocket as unknown as new (
  url: string,
  options: { headers: Record<string, string> },
) => WebSocket;

// A busy computer is not an unreachable one.
setDefaultAutoSelectFamilyAttemptTimeout(5000);

const problems: string[] = [];
const expectThat = (isSo: boolean, what: string) => {
  console.log(`  ${isSo ? 'ok ' : 'NO '} ${what}`);
  if (!isSo) problems.push(what);
};
const percentile = (times: readonly number[], share: number) =>
  Math.round(times.toSorted((a, b) => a - b)[Math.floor((times.length - 1) * share)] ?? NaN);

const connect = (from: string) => {
  const socket = new NodeSocket(`ws://${HOST}/world`, {
    headers: { ...AGENT, Origin: 'http://localhost:4174', 'X-From': from },
  });
  socket.binaryType = 'arraybuffer';
  return socket;
};

/** Someone who follows the rules. Only reads what is needed to know how long everything takes. */
class Guest {
  readonly socket: WebSocket;
  welcome = NaN;
  goodbye = '';
  isGone = false;
  bytes = 0;
  readonly answers: number[] = [];
  readonly heard = new Map<string, number>();
  private readonly asked = new Map<number, number>();
  private n = 0;

  /** Everyone has another name, so nobody gets a number behind it. */
  constructor(
    private readonly name: string,
    from: string,
  ) {
    const start = performance.now();
    this.socket = connect(from);
    this.socket.onopen = () => {
      this.send({ type: 'hello', protocol: 1, engine: 2, name });
    };
    this.socket.onclose = () => {
      this.isGone = true;
    };
    this.socket.onerror = () => undefined;
    this.socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      const now = performance.now();
      if (typeof data !== 'string') {
        // Only the world is not text.
        this.bytes += data.byteLength;
        if (Number.isNaN(this.welcome)) this.welcome = now - start;
        return;
      }
      this.bytes += data.length;
      const message = JSON.parse(data) as {
        type: string;
        reason?: string;
        name?: string;
        n?: number;
      };
      const kind = message.reason ? `${message.type} ${message.reason}` : message.type;
      this.heard.set(kind, (this.heard.get(kind) ?? 0) + 1);
      if (message.type === 'bye') this.goodbye = message.reason ?? '';
      if (message.type === 'deed' && message.name !== this.name) return;
      const asked = this.asked.get(message.n ?? 0);
      if (asked === undefined) return;
      this.asked.delete(message.n ?? 0);
      this.answers.push(now - asked);
    };
  }

  /** How many wishes nobody has answered. */
  get open(): number {
    return this.asked.size;
  }

  send(message: object): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  wish(wish: Wish): void {
    this.asked.set(++this.n, performance.now());
    this.send({ type: 'act', n: this.n, wish });
  }
}

/** Someone who sees the same world as a page does. */
function watch(name: string, from: string) {
  const socket = connect(from);
  const news: News[] = [];
  const follower = new Follower(
    (data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    },
    (one) => news.push(one),
  );
  const add = inOrder(
    (data: string | ArrayBuffer) =>
      readFromKeeper(typeof data === 'string' ? data : new Uint8Array(data)),
    (reading) => {
      follower.receive(reading, performance.now());
    },
    (error) => {
      problems.push(String(error));
    },
  );
  socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
    add(data);
  };
  socket.onopen = () => {
    follower.hello(name);
  };
  const timer = setInterval(() => follower.advance(performance.now()), 100);
  return {
    follower,
    news,
    stop: () => {
      clearInterval(timer);
      socket.close();
    },
  };
}

const anyPlace = () => 2000 + Math.trunc(Math.random() * 36_000);
const BRUSHES = ['meadow', 'bush', 'tree', 'water', 'sand', 'rock', 'rabbit'] as const;
const anyWish = (): Wish => {
  const at = anyPlace();
  const chance = Math.random();
  if (chance < 0.05) return { kind: 'weather', weather: 'rain' };
  if (chance < 0.1) return { kind: 'disaster', disaster: 'quake', at };
  if (chance < 0.2) return { kind: 'undo' };
  const brush = BRUSHES[Math.trunc(Math.random() * BRUSHES.length)] ?? 'meadow';
  return { kind: 'brush', brush, size: 1, places: [at, at + 1, at + 2] };
};
/** All of them draw, each about every six seconds. */
async function draw(guests: readonly Guest[], time: number): Promise<void> {
  const pause = 6000 / guests.length;
  const end = performance.now() + time;
  for (let i = 0; performance.now() < end; i++) {
    guests[i % guests.length]?.wish(anyWish());
    await wait(pause);
  }
  await wait(1000);
}
const sum = (numbers: readonly number[]) => numbers.reduce((all, one) => all + one, 0);
const heardBy = (guests: readonly Guest[]) => {
  const all = new Map<string, number>();
  for (const { heard } of guests)
    for (const [kind, count] of heard) all.set(kind, (all.get(kind) ?? 0) + count);
  return all;
};
/** The worlds of two watchers at the same tick. */
async function areSame(watchers: readonly ReturnType<typeof watch>[]): Promise<boolean> {
  const prints = new Map<number, Set<string>>();
  const counts = new Map<number, number>();
  for (let i = 0; i < 25; i++) {
    for (const { follower } of watchers) {
      // All of them go to the same moment, which is not the one of their last step.
      follower.advance(performance.now());
      const { world } = follower;
      if (!world) return false;
      prints.set(world.tick, (prints.get(world.tick) ?? new Set()).add(fingerprint(world)));
      counts.set(world.tick, (counts.get(world.tick) ?? 0) + 1);
    }
    await wait(40);
  }
  const shared = [...prints].filter(([tick]) => (counts.get(tick) ?? 0) > 1);
  return shared.length > 0 && shared.every(([, { size }]) => size === 1);
}

await control('new');
const start = await control('time');
console.log(`${MAX_VISITORS} visitors come at the same moment`);
const watchers = Array.from({ length: WATCHERS }, (_, i) => watch(`Watcher ${i}`, `10.1.0.${i}`));
const guests = Array.from(
  { length: MAX_VISITORS - WATCHERS },
  (_, i) => new Guest(`Guest ${i}`, `10.2.${i >> 2}.1`),
);
await wait(5000);
const welcomes = guests.map(({ welcome }) => welcome);
console.log(
  `  welcome after ${percentile(welcomes, 0.5)} ms, the last one ${percentile(welcomes, 1)} ms`,
);
console.log(`  the server computes ${(await control('time')) - start} ms for that`);
expectThat(!welcomes.some(Number.isNaN), 'all are let in');
const late = new Guest('Late', '10.3.0.1');
await wait(500);
expectThat(late.goodbye === 'full', 'one more is told that it is full');

console.log('All of them draw');
const before = { time: await control('time'), now: performance.now(), heard: heardBy(guests) };
const bytesBefore = sum(guests.map(({ bytes }) => bytes));
await draw(guests, 18_000);
const seconds = (performance.now() - before.now) / 1000;
const load = (await control('time')) - before.time;
const answers = guests.flatMap((guest) => guest.answers);
const bytes = (sum(guests.map((guest) => guest.bytes)) - bytesBefore) / guests.length / seconds;
console.log(
  `  ${answers.length} answers after ${percentile(answers, 0.5)} ms, 95 % within ` +
    `${percentile(answers, 0.95)} ms, the last one ${percentile(answers, 1)} ms`,
);
console.log(`  ${Math.round(bytes)} bytes per second for each of them`);
console.log(`  the server computes ${Math.round(load / seconds / 10)} % of the time`);
console.log(`  ${[...heardBy(guests)].map(([kind, count]) => `${kind} ${count}`).join(', ')}`);
expectThat(sum(guests.map(({ open }) => open)) === 0, 'every wish has got an answer');
expectThat(
  guests.every(({ isGone }) => !isGone),
  'nobody was sent away',
);
expectThat(percentile(answers, 0.95) < 250, 'answers come within a quarter of a second');
expectThat(await areSame(watchers), 'all see the same world');
expectThat(
  watchers.every(({ news }) => !news.some(({ kind }) => kind === 'lost')),
  'none was lost',
);

console.log('Half of them go, and others come who mean no good');
for (const { socket } of guests.splice(50)) socket.close();
for (const guest of guests) guest.answers.length = 0;
await wait(500);
const attack = { time: await control('time'), now: performance.now() };
const bad = {
  garbage: new Guest('Garbage', '10.9.0.1'),
  large: new Guest('Large', '10.9.0.2'),
  flood: new Guest('Flood', '10.9.0.3'),
  resync: new Guest('Resync', '10.9.0.4'),
  rude: new Guest('Rude', '10.9.0.5'),
};
await wait(500);
const say = (guest: Guest, data: string | Uint8Array<ArrayBuffer>) => {
  if (guest.socket.readyState === WebSocket.OPEN) guest.socket.send(data);
};
const work = draw(guests, 15_000);
for (let i = 0; i < 10; i++) {
  say(bad.garbage, new Uint8Array(randomBytes(200)));
  say(bad.garbage, '['.repeat(3000));
  say(bad.garbage, '{"type":"act","n":1e99,"wish":{"__proto__":{"kind":"undo"}}}');
}
for (let i = 0; i < 20; i++) say(bad.large, 'x'.repeat(1_000_000));
for (let i = 0; i < 3000; i++) bad.flood.wish(anyWish());
for (let i = 0; i < 3000; i++) bad.resync.send({ type: 'resync' });
// From one address, again and again.
const storm = Array.from({ length: 200 }, (_, i) => new Guest(`Storm ${i}`, '10.9.0.6'));
// They come, and never say who they are.
const silent = Array.from({ length: 40 }, (_, i) => connect(`10.8.${i}.1`));
await wait(500);
expectThat(bad.flood.goodbye === 'flood', 'who never stops has to go');
expectThat(bad.resync.goodbye === 'flood', 'so has who wants the world again and again');
expectThat(['broken', 'flood'].includes(bad.garbage.goodbye), 'so has who only sends garbage');
expectThat(['broken', 'flood'].includes(bad.large.goodbye), 'so has who sends far too much');
const again = new Guest('Again', '10.9.0.3');
await wait(1000);
expectThat(again.goodbye === 'flood', 'and cannot come back at once');
const inside = storm.filter(({ welcome }) => !Number.isNaN(welcome)).length;
expectThat(inside <= 5, `only ${inside} of 200 from the same address are let in`);
await work;
expectThat(
  silent.every(({ readyState }) => readyState >= WebSocket.CLOSING),
  'who never says hello has to go',
);
const calm = guests.flatMap((guest) => guest.answers);
const attackSeconds = (performance.now() - attack.now) / 1000;
console.log(
  `  meanwhile ${calm.length} answers after ${percentile(calm, 0.5)} ms, 95 % within ` +
    `${percentile(calm, 0.95)} ms, the last one ${percentile(calm, 1)} ms; the server computes ` +
    `${Math.round(((await control('time')) - attack.time) / attackSeconds / 10)} % of the time`,
);
expectThat(
  guests.every(({ isGone }) => !isGone),
  'nobody else had to go',
);
expectThat(percentile(calm, 0.95) < 250, 'nobody else has to wait');
expectThat(await areSame(watchers), 'all still see the same world');

for (const { stop } of watchers) stop();
for (const { socket } of [...guests, ...storm]) socket.close();
await wait(1000);
console.log(problems.length === 0 ? 'All is well.' : `${problems.length} problems`);
process.exit(problems.length === 0 ? 0 : 1);
