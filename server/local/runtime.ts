import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { ObjectState, Rows, Socket } from '../src/cloudflare.ts';

/** What the runtime of Cloudflare has and Node does not: an answer that opens a WebSocket. */
export class SwitchingResponse extends Response {
  private readonly given: number | undefined;

  constructor(body?: BodyInit | null, init?: ResponseInit) {
    super(body, init?.status === 101 ? {} : init);
    this.given = init?.status;
  }

  override get status(): number {
    return this.given ?? super.status;
  }
}

/** The storage of an object and all that it can ask for, in the memory of this computer. */
export function makeState(asks: {
  setAlarm: (time: number) => void;
  abort: (reason: string) => void;
}) {
  const database = new DatabaseSync(':memory:');
  let ready: Promise<void> = Promise.resolve();
  let sockets: Socket[] = [];
  const state: ObjectState = {
    storage: {
      sql: {
        exec: (query, ...values): Rows => {
          const statement = database.prepare(query);
          const given = values as SQLInputValue[];
          const rows = query.startsWith('SELECT') ? statement.all(...given) : [];
          if (!query.startsWith('SELECT')) statement.run(...given);
          return { toArray: () => rows };
        },
      },
      setAlarm: (time) => {
        asks.setAlarm(time);
        return Promise.resolve();
      },
    },
    acceptWebSocket: (socket) => sockets.push(socket),
    getWebSockets: () => sockets,
    blockConcurrencyWhile: (work) => (ready = work()),
    abort: asks.abort,
  };
  return {
    state,
    database,
    /** When the object has read what was saved. */
    ready: () => ready,
    forgetSockets: () => {
      sockets = [];
    },
  };
}
