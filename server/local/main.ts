// The real server of the shared world on this computer, without Cloudflare and without any package. It
// is for the tests in browsers, and for trying things out. Nothing is kept when it ends.
//
//   npm run server
import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Env, Socket } from '../src/cloudflare.ts';
import { FrameReader, OPCODES, writeFrame } from './frames.ts';
import { SwitchingResponse, makeState } from './runtime.ts';

const PORT = Number(process.env['PORT'] ?? 4175);
const ORIGINS = process.env['ORIGINS'] ?? 'http://localhost:4174 http://localhost:5173';
/** Only for this computer, where nobody else can connect. */
const OWNER_KEY = 'only-for-tests-on-this-computer-0123456789';

/** The side of a connection that belongs to the server. */
class NetSocket implements Socket {
  private stream: Duplex | undefined;
  private waiting: Buffer[] = [];
  private isClosed = false;

  accept(): void {
    // Nothing has to be done for that.
  }

  /** Until the answer is out, nothing can be sent. */
  attach(stream: Duplex): void {
    this.stream = stream;
    for (const data of this.waiting.splice(0)) this.write(data);
  }

  send(data: string | Uint8Array): void {
    if (this.isClosed) throw new Error('closed');
    const isText = typeof data === 'string';
    this.write(writeFrame(isText ? OPCODES.text : OPCODES.binary, Buffer.from(data as string)));
  }

  close(code = 1000, reason = ''): void {
    if (this.isClosed) throw new Error('closed');
    this.isClosed = true;
    const data = Buffer.concat([Buffer.from([code >> 8, code & 255]), Buffer.from(reason)]);
    this.write(writeFrame(OPCODES.close, data));
  }

  cut(): void {
    this.isClosed = true;
    this.stream?.destroy();
  }

  write(data: Buffer): void {
    if (this.stream) this.stream.write(data);
    else this.waiting.push(data);
  }
}

let opened: NetSocket | undefined;
Object.assign(globalThis, {
  Response: SwitchingResponse,
  WebSocketPair: class {
    0 = new NetSocket();
    1 = (opened = new NetSocket());
  },
});
// They need what was just put in place.
const { SharedWorld, default: worker } = await import('../src/index.ts');

/** A world of its own for each browser, so that several of them can be tested at the same time. */
async function makeRoom() {
  const streams = new Set<NetSocket>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const { state, ready, forgetSockets } = makeState({
    setAlarm: (time) => {
      clearTimeout(timer);
      timer = setTimeout(() => void object.alarm(), time - Date.now());
    },
    abort: (reason) => {
      console.error(reason);
    },
  });
  const env: Env = {
    ALLOWED_ORIGINS: ORIGINS,
    OWNER_KEY,
    WORLD: {
      idFromName: (name) => name,
      get: () => ({ fetch: (request) => object.fetch(request) }),
    },
  };
  let object = new SharedWorld(state, env);
  await ready();
  return {
    env,
    streams,
    /** So many times someone has tried to connect. */
    tries: 0,
    /** While it is down, nobody can connect. */
    isDown: false,
    get object() {
      return object;
    },
    restart: async () => {
      object = new SharedWorld(state, env);
      await ready();
      forgetSockets();
    },
    end: () => {
      clearTimeout(timer);
      for (const socket of streams) socket.cut();
    },
  };
}
type Room = Awaited<ReturnType<typeof makeRoom>>;
const rooms = new Map<string, Promise<Room>>();
const roomOf = (message: IncomingMessage): [string, Promise<Room>] => {
  const key = message.headers['user-agent'] ?? '';
  let room = rooms.get(key);
  if (!room) {
    room = makeRoom();
    rooms.set(key, room);
  }
  return [key, room];
};

function toRequest(message: IncomingMessage, body?: string): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers)) headers.set(name, String(value));
  // Everyone comes from elsewhere, unless they say from where. Otherwise only a few could come from
  // the same computer.
  headers.set('CF-Connecting-IP', headers.get('X-From') ?? `10.0.0.${message.socket.remotePort}`);
  const url = new URL(message.url ?? '/', `http://localhost:${PORT}`);
  return new Request(url, { method: message.method ?? 'GET', headers, ...(body && { body }) });
}

/**
 * What the tests do to the server: `/test/new`, `/test/restart`, `/test/down`, `/test/up`,
 * `/test/quota`. The answer is how many times someone has tried to connect since the last new one, or
 * for `/test/time`, how many milliseconds this program has been computing.
 */
async function control(message: IncomingMessage): Promise<number> {
  const [key, before] = roomOf(message);
  const room = await before;
  switch (message.url) {
    case '/test/new':
      room.end();
      rooms.set(key, makeRoom());
      await rooms.get(key);
      break;
    case '/test/restart':
      await room.restart();
      break;
    case '/test/down':
      room.isDown = true;
      for (const socket of room.streams) socket.cut();
      break;
    case '/test/up':
      room.isDown = false;
      break;
    case '/test/time': {
      const { user, system } = process.cpuUsage();
      return Math.round((user + system) / 1000);
    }
    case '/test/quota':
      // Nearly all that a day has. The next beat notices it.
      room.object['budget'].add(Date.now(), { requests: 96_000 });
  }
  return room.tries;
}

const server = createServer((message, answer) => {
  const chunks: Buffer[] = [];
  message.on('data', (chunk: Buffer) => chunks.push(chunk));
  message.on('end', () => {
    void (async () => {
      if (message.url?.startsWith('/test/')) {
        answer.end(String(await control(message)));
        return;
      }
      const { env } = await roomOf(message)[1];
      const response = await worker.fetch(
        toRequest(message, Buffer.concat(chunks).toString()),
        env,
      );
      answer.writeHead(response.status).end(await response.text());
    })();
  });
});

server.on('upgrade', (message, stream) => {
  void (async () => {
    const room = await roomOf(message)[1];
    room.tries++;
    stream.on('error', () => stream.destroy());
    if (room.isDown) {
      stream.destroy();
      return;
    }
    opened = undefined;
    const response = await worker.fetch(toRequest(message), room.env);
    // Nothing else can have been opened since then: that part does not wait for anything.
    const socket = opened as NetSocket | undefined;
    if (response.status !== 101 || !socket) {
      stream.end(`HTTP/1.1 ${response.status} No\r\n\r\n`);
      return;
    }
    const key = `${message.headers['sec-websocket-key'] ?? ''}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`;
    stream.write(
      'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${createHash('sha1').update(key).digest('base64')}\r\n\r\n`,
    );
    socket.attach(stream);
    room.streams.add(socket);
    const reader = new FrameReader();
    let parts: Buffer[] = [];
    let isText = true;
    stream.on('data', (chunk: Buffer) => {
      for (const { opcode, isFinal, data } of reader.read(chunk)) {
        if (opcode === OPCODES.close) {
          void room.object.webSocketClose(socket);
          stream.end();
        }
        if (opcode === OPCODES.ping) socket.write(writeFrame(OPCODES.pong, data));
        if (opcode > OPCODES.binary) continue;
        if (opcode !== OPCODES.more) isText = opcode === OPCODES.text;
        parts.push(data);
        if (!isFinal) continue;
        const whole = Buffer.concat(parts);
        parts = [];
        room.object.webSocketMessage(socket, isText ? whole.toString() : whole);
      }
    });
    stream.on('close', () => {
      room.streams.delete(socket);
      void room.object.webSocketClose(socket);
    });
  })();
});

server.listen(PORT, 'localhost', () => {
  console.log(`The shared world is at ws://localhost:${PORT}/world`);
});
