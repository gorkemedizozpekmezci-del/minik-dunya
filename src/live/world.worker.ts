import { WorldHost } from './host.ts';
import type { ToWorker } from './protocol.ts';

const host = new WorldHost((message, transfer) => {
  postMessage(message, { transfer });
});

onmessage = ({ data }: MessageEvent<ToWorker>) => {
  host.receive(data);
};
