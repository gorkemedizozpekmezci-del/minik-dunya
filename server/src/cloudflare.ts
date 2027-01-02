/**
 * The few things of the runtime of Cloudflare that are used here. Its own types describe thousands of
 * others, and would be one more package to install.
 */
export interface Socket {
  accept(): void;
  send(data: string | Uint8Array): void;
  close(code?: number, reason?: string): void;
}

export interface Rows {
  toArray(): Record<string, unknown>[];
}

export interface ObjectState {
  storage: {
    sql: { exec(query: string, ...values: unknown[]): Rows };
    setAlarm(time: number): Promise<void>;
  };
  acceptWebSocket(socket: Socket): void;
  getWebSockets(): Socket[];
  blockConcurrencyWhile(work: () => Promise<void>): Promise<void>;
  /** Forgets all that is only in memory, and begins again with what was saved. */
  abort(reason: string): void;
}

export interface ObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

export interface Env {
  WORLD: ObjectNamespace;
  /** Pages that may connect, with spaces in between. */
  ALLOWED_ORIGINS?: string;
  /** Kept by `wrangler secret put OWNER_KEY`, and never in this repository. */
  OWNER_KEY?: string;
}

export function makeSockets(): [client: Socket, server: Socket] {
  const Pair = (globalThis as unknown as { WebSocketPair: new () => Record<0 | 1, Socket> })
    .WebSocketPair;
  const pair = new Pair();
  return [pair[0], pair[1]];
}

export const switchTo = (client: Socket): Response =>
  new Response(null, { status: 101, webSocket: client } as ResponseInit);
