import { createStore } from 'zustand/vanilla';
import type { Engine } from '../live/protocol.ts';
import type { VisitorNote } from '../together/notes.ts';
import { NO_WAIT, type Patience } from './patience.ts';
import type { Connection, FromVisit, No, ToVisit, VisitNews } from './protocol.ts';

/** Where the shared world is. Tests have their own one. */
const ADDRESS =
  (import.meta.env['VITE_WORLD_URL'] as string | undefined) ??
  'wss://toplu.minik-dunya.workers.dev/world';

export interface VisitState {
  connection: Connection;
  /** How many are there, with this one. */
  people: number;
  /** The name that the others see, or an empty one before they can. */
  name: string;
  notes: readonly VisitorNote[];
  patience: Patience;
  /** Whether the owner has stopped the world. */
  isPaused: boolean;
  /** Why the last wish did not come true. */
  refusal: { reason: No; wait: number } | null;
}

export const NOTHING_KNOWN: Omit<VisitState, 'connection'> = {
  people: 0,
  name: '',
  notes: [],
  patience: NO_WAIT,
  isPaused: false,
  refusal: null,
};

/**
 * A visit to the shared world. All that has to do with the network is in a worker of its own, and that
 * is only loaded when someone really wants to go there.
 */
export class Visit {
  readonly store = createStore<VisitState>(() => ({
    connection: { phase: 'connecting' },
    ...NOTHING_KNOWN,
  }));
  readonly engine: Engine;
  private readonly worker = new Worker(new URL('./visit.worker.ts', import.meta.url), {
    type: 'module',
  });

  constructor(name: string) {
    const { worker } = this;
    this.engine = {
      send: (message, transfer = []) => {
        worker.postMessage(message, { transfer });
      },
      listen: (hear, fail) => {
        worker.onmessage = ({ data }: MessageEvent<FromVisit>) => {
          if (data.type === 'news') this.hear(data.news);
          else hear(data);
        };
        worker.onerror = fail;
      },
      stop: () => {
        worker.terminate();
      },
    };
    this.post({ type: 'visit', address: ADDRESS, name });
  }

  setHidden(isHidden: boolean): void {
    this.post({ type: 'hidden', isHidden });
  }

  /** Tries to connect at once. */
  retry(): void {
    this.post({ type: 'retry' });
  }

  closeRefusal(): void {
    this.store.setState({ refusal: null });
  }

  private post(message: ToVisit): void {
    this.worker.postMessage(message);
  }

  private hear(news: VisitNews): void {
    switch (news.kind) {
      case 'connection':
        // What was refused before is not what matters now.
        this.store.setState({ connection: news.connection, refusal: null });
        break;
      case 'people':
        this.store.setState({ people: news.count });
        break;
      case 'name':
        this.store.setState({ name: news.name });
        break;
      case 'notes':
        this.store.setState({ notes: news.notes });
        break;
      case 'patience':
        this.store.setState({ patience: news.patience });
        break;
      case 'paused':
        this.store.setState({ isPaused: news.isPaused });
        break;
      case 'done':
        this.closeRefusal();
        break;
      case 'refused':
        this.store.setState({ refusal: { reason: news.reason, wait: news.wait } });
    }
  }
}
