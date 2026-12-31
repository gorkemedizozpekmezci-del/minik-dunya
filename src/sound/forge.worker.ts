import { BED_NAMES, makeBed, turned } from './beds.ts';
import type { Made } from './player.ts';
import { VARIANTS, VOICE_NAMES, makeVoice } from './voices.ts';

/** Makes all the sounds, away from the page: this takes a moment, and the map must not stop for it. */
const send = (made: Made, transfer: Transferable[]) => {
  postMessage(made, { transfer });
};

for (const name of BED_NAMES) {
  const left = makeBed(name) as Float32Array<ArrayBuffer>;
  const right = turned(left) as Float32Array<ArrayBuffer>;
  send({ kind: 'bed', name, sound: [left, right] }, [left.buffer, right.buffer]);
}
for (const name of VOICE_NAMES) {
  const sounds = Array.from(
    { length: VARIANTS },
    (_, variant) => makeVoice(name, variant) as Float32Array<ArrayBuffer>,
  );
  send(
    { kind: 'voice', name, sounds },
    sounds.map(({ buffer }) => buffer),
  );
}
close();
