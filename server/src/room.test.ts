import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fingerprint, restoreWorld } from '../../src/sim/index.ts';
import { readKept } from '../../src/together/kept.ts';
import { readFromKeeper } from '../../src/together/protocol.ts';
import { FakeSocket, installRuntime, makeServer, until } from './testing.ts';

type Server = Awaited<ReturnType<typeof makeServer>>;

const START = Date.UTC(2027, 0, 1, 12);
const KEY = 'a-key-that-is-only-for-these-tests-0123456789';
const hello = (name: string) => ({ type: 'hello', protocol: 1, engine: 2, name });
const rain = { type: 'act', n: 1, wish: { kind: 'weather', weather: 'rain' } };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: START });
  installRuntime();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const enter = async (server: Server, name: string, ip?: string) => {
  const { socket } = await server.visit(ip);
  server.say(socket, hello(name));
  await until(() => socket.sent.length > 0);
  return socket;
};
const saves = ({ database }: Server) => database.prepare('SELECT data, usage FROM now').all();
const savedWorld = async (server: Server) => {
  const kept = await readKept(saves(server)[0]?.['data'] as Uint8Array);
  if (!kept) throw new Error('nothing is saved');
  return kept;
};

describe('a safe point', () => {
  it('keeps what was done, but not who did it', async () => {
    const server = await makeServer();
    const ada = await enter(server, 'Ada');
    server.say(ada, rain);
    await server.ring();
    expect((await savedWorld(server)).notes).toMatchObject([{ name: 'Ada' }]);
    const rows = server.database.prepare('SELECT data FROM points').all();
    const points = await Promise.all(rows.map(({ data }) => readKept(data as Uint8Array)));
    expect(points.length).toBeGreaterThan(0);
    for (const point of points) {
      expect(point?.notes).toMatchObject([{ name: '', doing: { weather: 'rain' } }]);
    }
  });
});

describe('the server', () => {
  it('only lets the page itself in, and wakes nothing for all others', async () => {
    const server = await makeServer();
    const fetch = vi.spyOn(server.room, 'fetch');
    const status = async (path: string, headers = {}, init = {}) =>
      (await server.ask(path, headers, init)).status;
    expect(await status('/')).toBe(404);
    expect(await status('/world')).toBe(404);
    expect(await status('/owner')).toBe(404);
    expect(await status('/world', { Upgrade: 'websocket' })).toBe(403);
    expect((await server.visit('1.1.1.1', 'https://page.example.evil')).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
    expect((await server.visit()).status).toBe(101);
  });

  it('welcomes a visitor, tells what happens, and saves it once, a little later', async () => {
    const server = await makeServer();
    const [ada, mert] = [
      await enter(server, 'Ada', '1.1.1.1'),
      await enter(server, 'Mert', '2.2.2.2'),
    ];
    const welcome = await readFromKeeper(ada.sent[0]);
    expect(welcome).toMatchObject({ ok: true, value: { name: 'Ada', seq: 0 } });
    server.say(ada, rain);
    server.say(ada, { ...rain, n: 2, wish: { kind: 'calm' } });
    await until(() => ada.messages.length === 2 && mert.messages.length === 1);
    expect(ada.messages).toMatchObject([
      { type: 'deed', seq: 1, name: 'Ada' },
      { type: 'refused', n: 2, reason: 'nothing' },
    ]);
    expect(mert.messages).toMatchObject([{ type: 'deed', seq: 1, name: 'Ada' }]);
    expect(saves(server)).toEqual([]);
    vi.advanceTimersByTime(2000);
    await until(() => saves(server).length > 0);
    expect(await savedWorld(server)).toMatchObject({ seq: 1, world: { weather: 'rain' } });
    expect(server.aborted).toEqual([]);
  });

  it('goes on as long as someone is there, and then sleeps', async () => {
    const server = await makeServer();
    expect(server.alarm).toBeUndefined();
    const ada = await enter(server, 'Ada');
    expect(server.alarm).toBe(START + 8000);
    for (let i = 1; i <= 3; i++) {
      vi.setSystemTime(START + i * 8000);
      await server.ring();
      expect(server.alarm).toBe(START + (i + 1) * 8000);
    }
    await until(() => ada.messages.length === 3);
    expect(ada.messages.map(({ tick }) => tick)).toEqual([80, 160, 240]);
    vi.setSystemTime(START + 25_000);
    await server.room.webSocketClose(ada);
    expect((await savedWorld(server)).world.tick).toBe(250);
    await server.ring();
    expect(server.alarm).toBeUndefined();
  });

  it('closes connections that never say hello', async () => {
    const server = await makeServer();
    const { socket } = await server.visit();
    vi.advanceTimersByTime(5900);
    expect(socket.closed).toBeUndefined();
    vi.advanceTimersByTime(200);
    await until(() => socket.closed !== undefined);
    expect(socket.messages).toEqual([{ type: 'bye', reason: 'silent' }]);
  });

  it('tells why nobody more can come from the same address', async () => {
    const server = await makeServer();
    for (let i = 0; i < 5; i++) await server.visit();
    const { status, socket } = await server.visit();
    expect(status).toBe(101);
    expect(socket.messages).toEqual([{ type: 'bye', reason: 'many' }]);
    expect(socket.closed?.reason).toBe('many');
    expect((await server.visit('5.6.7.8')).socket.messages).toEqual([]);
  });

  it('is the same world after a restart, and lets all connect again', async () => {
    const server = await makeServer();
    const ada = await enter(server, 'Ada');
    server.say(ada, rain);
    vi.setSystemTime(START + 8000);
    await server.ring();
    const before = await savedWorld(server);
    await server.restart();
    expect(ada.closed?.code).toBe(1012);
    // Whatever still comes from there means nothing any more.
    server.say(ada, rain);
    const again = await readFromKeeper((await enter(server, 'Ada')).sent[0]);
    if (!again.ok || again.value.type !== 'welcome') throw new Error('no welcome');
    expect(again.value.seq).toBe(1);
    expect(fingerprint(restoreWorld(again.value.world))).toBe(
      fingerprint(restoreWorld(before.world)),
    );
  });

  it('goes back to the newest safe point if the world cannot be read', async () => {
    const server = await makeServer();
    await enter(server, 'Ada');
    vi.setSystemTime(START + 8000);
    await server.ring();
    const { world } = await savedWorld(server);
    server.database.prepare('UPDATE now SET data = ?').run(new Uint8Array([1, 2, 3]));
    vi.setSystemTime(START + 9000);
    await server.restart();
    const back = await readFromKeeper((await enter(server, 'Ada')).sent[0]);
    expect(back).toMatchObject({ ok: true, value: { world: { tick: world.tick } } });
    const broken = server.database.prepare('SELECT data FROM points WHERE slot = 300').get();
    expect(broken?.['data']).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('starts again from what was saved when something goes wrong in the middle', async () => {
    const server = await makeServer();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ada = await enter(server, 'Ada');
    const { keeper } = server.room as unknown as { keeper: { receive: () => void } };
    keeper.receive = () => {
      throw new Error('a mistake');
    };
    server.say(ada, rain);
    expect(server.aborted).toHaveLength(1);
    expect(error).toHaveBeenCalledOnce();
  });

  it('closes a connection on which something could not be sent', async () => {
    const server = await makeServer();
    const { socket } = await server.visit();
    vi.spyOn(socket, 'send').mockImplementation(() => {
      throw new Error('too much');
    });
    server.say(socket, hello('Ada'));
    await until(() => socket.closed !== undefined);
    expect(socket.closed?.code).toBe(1011);
  });

  it('says goodbye before the day is used up, and remembers it', async () => {
    const server = await makeServer();
    const ada = await enter(server, 'Ada');
    vi.setSystemTime(START + 8000);
    await server.ring();
    const use = (rows: number) => {
      const day = Math.floor(START / 86_400_000);
      const usage = JSON.stringify({ day, requests: 0, rows, seconds: 0 });
      server.database.prepare('UPDATE now SET usage = ?').run(usage);
    };
    use(90_000);
    await server.restart();
    const mert = await enter(server, 'Mert');
    server.say(mert, rain);
    await until(() => mert.messages.length > 0);
    expect(mert.messages).toMatchObject([{ type: 'refused', reason: 'quota' }]);
    use(96_000);
    await server.restart();
    expect((await server.visit()).socket.messages).toEqual([{ type: 'bye', reason: 'quota' }]);
    vi.setSystemTime(START + 86_400_000);
    expect((await server.visit()).socket.messages).toEqual([]);
    expect(ada.closed).toBeDefined();
  });
});

describe('the owner', () => {
  it('needs a long key, and https', async () => {
    const open = await makeServer();
    expect((await open.obey({ command: 'status' }, '')).status).toBe(503);
    const short = await makeServer({ OWNER_KEY: 'short' });
    expect((await short.obey({ command: 'status' }, 'short')).status).toBe(503);
    const server = await makeServer({ OWNER_KEY: KEY });
    expect((await server.obey({ command: 'status' }, KEY)).status).toBe(200);
    expect((await server.obey({ command: 'explode' }, KEY)).status).toBe(400);
  });

  it('cannot be guessed: after five wrong keys, not even the right one works for a while', async () => {
    const server = await makeServer({ OWNER_KEY: KEY });
    const attempt = async (key: string, ip?: string) =>
      (await server.obey({ command: 'status' }, key, ip)).status;
    const wrong = await Promise.all(Array.from({ length: 7 }, (_, i) => attempt(`${KEY}${i}`)));
    expect(wrong).toEqual([401, 401, 401, 401, 401, 429, 429]);
    expect(await attempt(KEY)).toBe(429);
    expect(await attempt(KEY, '8.8.8.8')).toBe(200);
    vi.setSystemTime(START + 120_000);
    expect(await attempt(KEY)).toBe(200);
  });

  it('keeps waiting who has to wait, also when many others try', async () => {
    const server = await makeServer({ OWNER_KEY: KEY });
    const attempt = async (key: string, ip: string) =>
      (await server.obey({ command: 'status' }, key, ip)).status;
    const others = (count: number, net: number) =>
      Promise.all(
        Array.from({ length: count }, (_, i) => attempt('no', `10.${net}.${i >> 8}.${i & 255}`)),
      );
    await others(990, 0);
    // These have long been forgiven when the next ones come.
    vi.setSystemTime(START + 3_600_000);
    await Promise.all(Array.from({ length: 5 }, () => attempt('no', '6.6.6.6')));
    await others(500, 1);
    expect(await attempt(KEY, '6.6.6.6')).toBe(429);
    const { wrongKeys } = server.room as unknown as { wrongKeys: Map<string, unknown> };
    await others(1000, 2);
    expect(wrongKeys.size).toBeLessThanOrEqual(1000);
  });

  it('can stop the world, go back in time and delete the notes', async () => {
    const server = await makeServer({ OWNER_KEY: KEY });
    const ada = await enter(server, 'Ada');
    vi.setSystemTime(START + 8000);
    await server.ring();
    const point = START + 8000;
    server.say(ada, rain);
    vi.setSystemTime(START + 16_000);
    expect(await server.obey({ command: 'pause' }, KEY)).toMatchObject({
      status: 200,
      data: { isPaused: true, tick: 160, deeds: 1, notes: 1, people: 1 },
    });
    expect((await savedWorld(server)).isPaused).toBe(true);
    expect((await server.obey({ command: 'back', time: 5 }, KEY)).status).toBe(404);
    const worlds = () => ada.sent.filter((data) => typeof data !== 'string').length;
    const back = await server.obey({ command: 'back', time: point }, KEY);
    expect(back.data).toMatchObject({ tick: 80, deeds: 2, isPaused: true });
    await until(() => worlds() === 2);
    // This can be taken back too.
    const times = (back.data['points'] as { time: number }[]).map(({ time }) => time);
    expect(times).toEqual([START + 16_000, point]);
    expect((await savedWorld(server)).world.weather).toBe('clear');
    await server.obey({ command: 'back', time: START + 16_000 }, KEY);
    expect((await savedWorld(server)).world).toMatchObject({ weather: 'rain', tick: 160 });
    expect((await server.obey({ command: 'clear-notes' }, KEY)).data).toMatchObject({ notes: 0 });
    expect((await server.obey({ command: 'resume' }, KEY)).data).toMatchObject({ isPaused: false });
  });
});

describe('a stand-in for a connection', () => {
  it('fails like a real one when it is closed', () => {
    const socket = new FakeSocket();
    socket.close();
    expect(() => {
      socket.send('');
    }).toThrow();
  });
});
