import type { Snapshot } from '../sim/index.ts';
import type { Engine, FromWorker } from './protocol.ts';

/** A world of this computer, which runs in a worker. */
export function startEngine(world: Snapshot): Engine {
  const worker = new Worker(new URL('./world.worker.ts', import.meta.url), { type: 'module' });
  const engine: Engine = {
    send: (message, transfer = []) => {
      worker.postMessage(message, { transfer });
    },
    listen: (hear, fail) => {
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        hear(data);
      };
      worker.onerror = fail;
    },
    stop: () => {
      worker.terminate();
    },
  };
  engine.send({ type: 'start', world });
  return engine;
}
