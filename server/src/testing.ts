import { vi } from 'vitest';
import worker from './index.ts';
import { SwitchingResponse, makeState } from '../local/runtime.ts';
import type { Env, Socket } from './cloudflare.ts';
import { SharedWorld } from './room.ts';

/** One end of a connection. It only remembers what was done with it. */
export class FakeSocket implements Socket {
  readonly sent: (string | Uint8Array)[] = [];
  closed: { code: number | undefined; reason: string | undefined } | undefined;

  accept(): void {
    // Nothing has to be done for that.
  }

  send(data: string | Uint8Array): void {
    if (this.closed) throw new Error('closed');
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    if (this.closed) throw new Error('closed');
    this.closed = { code, reason };
  }

  /** All that was not the world, which is packed. */
  get messages(): Record<string, unknown>[] {
    return this.sent
      .filter((data) => typeof data === 'string')
      .map((data) => JSON.parse(data) as Record<string, unknown>);
  }
}

const pairs: FakeSocket[] = [];

/** What is in the runtime of Cloudflare, but not in Node. */
export function installRuntime(): void {
  vi.stubGlobal('WebSocketPair', function makePair() {
    const pair = [new FakeSocket(), new FakeSocket()];
    pairs.push(pair[1] as FakeSocket);
    return pair;
  });
  vi.stubGlobal('Response', SwitchingResponse);
}

/** The one object, with a storage that stays when it is started again. */
export async function makeServer(settings: Partial<Env> = {}) {
  const aborted: string[] = [];
  let alarm: number | undefined;
  let room: SharedWorld;
  const { state, database, ready, forgetSockets } = makeState({
    setAlarm: (time) => {
      alarm = time;
    },
    abort: (reason) => aborted.push(reason),
  });
  const env: Env = {
    ALLOWED_ORIGINS: 'https://page.example http://localhost:5173',
    ...settings,
    WORLD: { idFromName: (name) => name, get: () => ({ fetch: (request) => room.fetch(request) }) },
  };
  const start = async () => {
    room = new SharedWorld(state, env);
    await ready();
  };
  await start();
  const ask = (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
    worker.fetch(new Request(`https://toplu.example${path}`, { ...init, headers }), env);
  return {
    database,
    aborted,
    ask,
    get alarm() {
      return alarm;
    },
    get room() {
      return room;
    },
    /** As if the computer on which it runs was changed. */
    restart: async () => {
      await start();
      forgetSockets();
    },
    ring: async () => {
      alarm = undefined;
      await room.alarm();
    },
    visit: async (ip = '1.2.3.4', origin = 'https://page.example') => {
      const response = await ask('/world', {
        Upgrade: 'websocket',
        Origin: origin,
        'CF-Connecting-IP': ip,
      });
      return { status: response.status, socket: pairs.pop() as FakeSocket };
    },
    say: (socket: FakeSocket, message: unknown) => {
      room.webSocketMessage(socket, JSON.stringify(message));
    },
    obey: async (command: unknown, key: string, ip = '9.9.9.9') => {
      const response = await ask(
        '/owner',
        { Authorization: `Bearer ${key}`, 'CF-Connecting-IP': ip },
        { method: 'POST', body: JSON.stringify(command) },
      );
      const text = await response.text();
      const data = text.startsWith('{') ? (JSON.parse(text) as Record<string, unknown>) : {};
      return { status: response.status, data };
    },
  };
}

/** Waits for what does not depend on the clock, such as packing a world. */
export async function until(isSo: () => boolean): Promise<void> {
  const end = performance.now() + 20_000;
  while (!isSo()) {
    if (performance.now() > end) throw new Error('It never happened.');
    await new Promise((resolve) => setImmediate(resolve));
  }
}
