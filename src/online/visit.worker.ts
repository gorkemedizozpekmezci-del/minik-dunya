import { VisitHost } from './host.ts';
import type { Wire } from './line.ts';
import type { ToVisit } from './protocol.ts';

const host = new VisitHost(
  (message, transfer) => {
    postMessage(message, { transfer });
  },
  (address) => {
    const socket = new WebSocket(address);
    socket.binaryType = 'arraybuffer';
    return socket as Wire;
  },
);

onmessage = ({ data }: MessageEvent<ToVisit>) => {
  host.receive(data);
};
