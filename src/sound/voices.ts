import type { Species } from '../sim/index.ts';
import {
  RATE,
  bandPass,
  createRandom,
  ease,
  fade,
  hiss,
  level,
  lowPass,
  silence,
  sing,
  swell,
  type Random,
} from './synth.ts';

export type VoiceName = Species | 'thunder';

const between = (from: number, to: number) => (share: number) => from + (to - from) * share;
/** Up to the middle and down again, or the other way around. */
const arch = (from: number, middle: number, to: number) => (share: number) =>
  share < 0.5
    ? from + (middle - from) * ease(share * 2)
    : middle + (to - middle) * ease(share * 2 - 1);

/** Voices with a throat have many tones. This is how strong they are around a frequency. */
const throat = (pitch: number, center: number, count: number) =>
  Array.from({ length: count }, (_, index) => {
    const away = Math.log2((pitch * (index + 2)) / center);
    return Math.exp(-away * away * 1.6);
  });

/** Runs a finished sound through a filter. */
const soften = (sound: Float32Array, frequency: number) => sound.map(lowPass(frequency));

type Make = (random: Random) => Float32Array;

/** They are drawings, not recordings: just enough to know who it is, and always gentle. */
const VOICES: Record<VoiceName, Make> = {
  /** Only the grass that it moves. */
  rabbit(random) {
    const sound = silence(1.1);
    for (let index = 0; index < 4; index++) {
      const [from, length] = [0.12 + index * 0.21 + random() * 0.05, 0.13 + random() * 0.07];
      const color = 1700 + random() * 900;
      hiss(sound, { from, length, color, width: 0.9, loud: fade(0.4, 0.6) }, random);
    }
    return soften(sound, 4500);
  },
  squirrel(random) {
    const sound = silence(1.2);
    for (let index = 0; index < 7; index++) {
      const top = 1500 - index * 45 + random() * 120;
      const pitch = between(top, top * 0.62);
      const loud = fade(0.25, 0.7);
      const from = 0.12 + index * 0.135 + random() * 0.015;
      sing(
        sound,
        { from, length: 0.075, pitch, loud, overtones: [0.5, 0.25], breath: 0.35 },
        random,
      );
    }
    return soften(sound, 4200);
  },
  /** A soft bleat. */
  deer(random) {
    const sound = silence(1.2);
    const base = 300 + random() * 40;
    const bend = arch(base * 0.92, base * 1.18, base * 0.8);
    const pitch = (share: number) => bend(share) * (1 + 0.012 * Math.sin(share * 50));
    const overtones = throat(base, 900, 7).map((strength) => strength * 0.6);
    sing(
      sound,
      { from: 0.1, length: 0.95, pitch, loud: fade(0.3, 0.45), overtones, breath: 0.12 },
      random,
    );
    return soften(sound, 2600);
  },
  boar(random) {
    const sound = silence(1.4);
    for (let index = 0; index < 4; index++) {
      const base = 88 + random() * 16;
      const loud = (share: number) =>
        fade(0.25, 0.5)(share) * (0.75 + 0.25 * Math.sin(share * 2 * Math.PI * 5));
      const from = 0.15 + index * 0.27 + random() * 0.04;
      const overtones = throat(base, 480, 11);
      const pitch = between(base * 1.1, base * 0.85);
      sing(sound, { from, length: 0.17, pitch, loud, overtones, breath: 0.3 }, random);
    }
    return soften(sound, 1300);
  },
  fox(random) {
    const sound = silence(1.3);
    for (let index = 0; index < 3; index++) {
      const top = 820 + random() * 90;
      const pitch = arch(top * 0.75, top, top * 0.6);
      const from = 0.17 + index * 0.33 + random() * 0.03;
      const overtones = [0.6, 0.4, 0.2];
      sing(
        sound,
        { from, length: 0.17, pitch, loud: fade(0.25, 0.6), overtones, breath: 0.3 },
        random,
      );
    }
    return soften(sound, 3000);
  },
  /** A long howl. */
  wolf(random) {
    const sound = silence(3.8);
    const base = 400 + random() * 60;
    const pitch = (share: number) => {
      const bend =
        share < 0.22 ? 0.66 + 0.34 * ease(share / 0.22) : 1 - 0.24 * ease((share - 0.62) / 0.38);
      return base * bend * (1 + 0.007 * Math.sin(share * 95));
    };
    const overtones = [0.42, 0.16, 0.07];
    sing(
      sound,
      { from: 0.05, length: 3.6, pitch, loud: fade(0.2, 0.4), overtones, breath: 0.05 },
      random,
    );
    return soften(sound, 2200);
  },
  /** A deep breath with a growl in it. */
  bear(random) {
    const sound = silence(1.8);
    const base = 78 + random() * 10;
    const shiver = (share: number) => 0.7 + 0.3 * Math.sin(share * 2 * Math.PI * 34);
    const loud = (share: number) => fade(0.35, 0.5)(share) * shiver(share);
    const overtones = throat(base, 330, 10);
    const pitch = arch(base, base * 1.15, base * 0.8);
    sing(sound, { from: 0.1, length: 1.5, pitch, loud, overtones, breath: 0.4 }, random);
    return soften(sound, 900);
  },
  /** A few notes that go up and down, never the same ones. */
  songbird(random) {
    const sound = silence(1.6);
    const middle = 3100 + random() * 700;
    let from = 0.1;
    for (let index = 0; index < 9 && from < 1.4; index++) {
      const length = 0.07 + random() * 0.09;
      const first = middle * (0.85 + random() * 0.4);
      const pitch = arch(first, first * (0.9 + random() * 0.35), first * (0.8 + random() * 0.3));
      sing(sound, { from, length, pitch, loud: fade(0.35, 0.55), overtones: [0.08] }, random);
      from += length + 0.035 + random() * 0.06;
    }
    return sound;
  },
  /** A cry from high above. */
  hawk(random) {
    const sound = silence(1.5);
    const top = 2350 + random() * 250;
    const pitch = (share: number) =>
      top * (1 - 0.3 * share) * (1 + 0.012 * Math.sin(share * 2 * Math.PI * 40));
    const overtones = [0.3, 0.12];
    sing(
      sound,
      { from: 0.05, length: 1.3, pitch, loud: fade(0.22, 0.6), overtones, breath: 0.22 },
      random,
    );
    return soften(sound, 5200);
  },
  owl(random) {
    const sound = silence(2.9);
    const base = 370 + random() * 40;
    const notes = [
      [0.1, 0.5],
      [0.95, 0.2],
      [1.22, 0.32],
      [1.75, 0.9],
    ] as const;
    for (const [from, length] of notes) {
      const pitch = arch(base * 0.95, base, base * 0.9);
      sing(
        sound,
        { from, length, pitch, loud: fade(0.3, 0.5), overtones: [0.1, 0.04], breath: 0.07 },
        random,
      );
    }
    return sound;
  },
  /** It jumps, and there are some bubbles. */
  fish(random) {
    const sound = silence(1.2);
    hiss(sound, { from: 0.05, length: 0.75, color: 900, width: 0.7, loud: fade(0.4, 0.6) }, random);
    for (let index = 0; index < 5; index++) {
      const low = 420 + random() * 300;
      const from = 0.35 + index * 0.12 + random() * 0.05;
      sing(
        sound,
        { from, length: 0.06, pitch: between(low, low * 1.7), loud: fade(0.3, 0.7) },
        random,
      );
    }
    return soften(sound, 2800);
  },
  duck(random) {
    const sound = silence(1.5);
    const base = 250 + random() * 30;
    for (let index = 0; index < 4; index++) {
      const strength = 1 - index * 0.16;
      const loud = (share: number) => fade(0.2, 0.5)(share) * strength;
      const pitch = arch(base * 0.95, base * 1.08, base * 0.8);
      const overtones = throat(base, 1250, 10);
      const from = 0.15 + index * 0.29 + random() * 0.03;
      sing(sound, { from, length: 0.19, pitch, loud, overtones, breath: 0.15 }, random);
    }
    return soften(sound, 3000);
  },
  frog(random) {
    const sound = silence(1.5);
    const base = 560 + random() * 130;
    for (let index = 0; index < 3; index++) {
      const pulse = (share: number) => 0.5 - 0.5 * Math.cos(share * 2 * Math.PI * 13);
      const loud = (share: number) => fade(0.2, 0.3)(share) * pulse(share);
      const from = 0.12 + index * 0.42 + random() * 0.04;
      const pitch = between(base, base * 1.12);
      sing(sound, { from, length: 0.29, pitch, loud, overtones: [0.45, 0.3, 0.15] }, random);
    }
    return soften(sound, 2600);
  },
  /** It rolls from far away. There is no bang. */
  thunder(random) {
    const sound = silence(5.5);
    // The upper part is for small loudspeakers, which cannot do the lower one.
    const [deep, middle] = [lowPass(95), bandPass(210, 0.8)];
    const rolls = Array.from({ length: 5 }, (_, index) => ({
      at: 0.7 + index * 0.75 + random() * 0.4,
      wide: 0.45 + random() * 0.4,
      loud: 1 - index * 0.17,
    }));
    return sound.map((_, index) => {
      const seconds = index / RATE;
      let loud = 0.12 * fade(0.2, 0.5)(index / sound.length);
      for (const roll of rolls)
        loud += roll.loud * Math.exp(-(((seconds - roll.at) / roll.wide) ** 2));
      const noise = random() * 2 - 1;
      return (deep(noise) * 2 + middle(noise) * 0.45) * loud;
    });
  },
};

export const VOICE_NAMES = Object.keys(VOICES) as VoiceName[];

/** Each voice has some ways to sound. */
export const VARIANTS = 2;

/** Makes a call. At its loudest moment, it is 1. */
export function makeVoice(name: VoiceName, variant: number): Float32Array {
  const random = createRandom((VOICE_NAMES.indexOf(name) + 1) * 1000 + variant);
  return level(swell(VOICES[name](random)), 1);
}
