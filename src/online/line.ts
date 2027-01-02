/** What is used of a WebSocket. */
export interface Wire {
  send: (data: string) => void;
  close: () => void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
}

const SECOND = 1000;
const LONGEST_PAUSE = 60 * SECOND;
/** Whoever was there for so long did not fail, so the next pause is short again. */
const GOOD_TIME = 30 * SECOND;
/** The keeper says something every 8 seconds. After such a silence, nobody is there any more. */
export const MAX_SILENCE = 30 * SECOND;

interface Ends {
  /** There is a new connection. Returns what hears all that comes through it. */
  open: (send: (data: string) => void) => (data: unknown) => void;
  lost: () => void;
}

/**
 * A connection that comes back by itself. The pauses get longer and longer, and are never quite the
 * same: otherwise all would come back at the same moment after the server has started again.
 */
export class Line {
  private wire: Wire | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private silence: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private openedAt = Infinity;

  constructor(
    private readonly connect: () => Wire,
    private readonly ends: Ends,
    private readonly random: () => number = Math.random,
  ) {}

  /** Connects now, even if it is not time yet. */
  start(): void {
    this.stop();
    let wire: Wire;
    try {
      wire = this.connect();
    } catch {
      this.fail();
      return;
    }
    this.wire = wire;
    this.openedAt = Infinity;
    this.listenOn();
    wire.onopen = () => {
      this.openedAt = Date.now();
      const hear = this.ends.open((data) => {
        wire.send(data);
      });
      wire.onmessage = ({ data }) => {
        this.listenOn();
        hear(data);
      };
    };
    wire.onclose = () => {
      this.fail();
    };
  }

  /** Closes the connection and does not come back. */
  stop(): void {
    clearTimeout(this.timer);
    clearTimeout(this.silence);
    const { wire } = this;
    this.wire = undefined;
    if (!wire) return;
    // Nothing that still comes from it means anything.
    wire.onopen = wire.onmessage = wire.onclose = null;
    wire.close();
  }

  private listenOn(): void {
    clearTimeout(this.silence);
    this.silence = setTimeout(() => {
      this.fail();
    }, MAX_SILENCE);
  }

  private fail(): void {
    if (Date.now() - this.openedAt >= GOOD_TIME) this.failures = 0;
    this.stop();
    const pause = Math.min(LONGEST_PAUSE, SECOND * 2 ** this.failures);
    this.failures++;
    this.timer = setTimeout(
      () => {
        this.start();
      },
      pause * (1 + this.random() * 0.3),
    );
    this.ends.lost();
  }
}
