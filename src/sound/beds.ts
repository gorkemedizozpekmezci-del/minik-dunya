import {
  bandPass,
  createRandom,
  endless,
  fade,
  hiss,
  level,
  lowPass,
  place,
  silence,
  sing,
  type Random,
} from './synth.ts';

/** The sounds that are there all the time. Each of them is played over and over. */
export const BED_NAMES = ['wind', 'water', 'rain', 'fire', 'insects', 'rumble'] as const;
export type BedName = (typeof BED_NAMES)[number];

/** Comes and goes a whole number of times, so that the end fits to the beginning. */
const wave = (share: number, times: number, shift = 0) =>
  0.5 + 0.5 * Math.sin(2 * Math.PI * (share * times + shift));

const shape = (sound: Float32Array, loud: (share: number) => number) =>
  sound.map((value, index) => value * loud(index / sound.length));

const add = (...sounds: readonly Float32Array[]): Float32Array => {
  const [first = silence(0), ...others] = sounds;
  return first.map((value, index) =>
    others.reduce((sum, other) => sum + (other[index] ?? 0), value),
  );
};

/** Puts many small sounds at any time into an endless one. */
function scatter(
  into: Float32Array,
  count: number,
  random: Random,
  make: () => Float32Array,
  loud: () => number,
): Float32Array {
  for (let index = 0; index < count; index++) {
    place(into, make(), Math.trunc(random() * into.length), loud());
  }
  return into;
}

const BEDS: Record<BedName, (random: Random) => Float32Array> = {
  /** Has all the heights in it. How strong the wind is decides what is heard of them. */
  wind(random) {
    const [low, middle, high] = [lowPass(260), bandPass(620, 0.6), bandPass(2300, 0.5)];
    const air = endless(9, (value) => low(value) * 1.3 + middle(value) * 0.7, random);
    const leaves = endless(9, high, random);
    return add(
      shape(air, (share) => 0.45 + 0.35 * wave(share, 1) + 0.2 * wave(share, 4, 0.3)),
      shape(leaves, (share) => 0.12 + 0.2 * wave(share, 2, 0.4) * wave(share, 5)),
    );
  },
  /** Small waves at a shore, and a bubble here and there. */
  water(random) {
    const [body, top] = [bandPass(420, 0.7), bandPass(1500, 0.8)];
    const waves = add(
      shape(
        endless(8, body, random),
        (share) => 0.35 + 0.65 * wave(share, 3) * wave(share, 5, 0.2),
      ),
      shape(endless(8, top, random), (share) => 0.3 * wave(share, 5, 0.25) ** 3),
    );
    const bubble = () => {
      const sound = silence(0.09);
      const low = 380 + random() * 500;
      const pitch = (share: number) => low * (1 + 0.6 * share);
      sing(sound, { from: 0, length: 0.09, pitch, loud: fade(0.3, 0.7) }, random);
      return sound;
    };
    return scatter(waves, 26, random, bubble, () => 0.05 + random() * 0.12);
  },
  rain(random) {
    const [body, low, top] = [bandPass(2200, 0.45), bandPass(800, 0.6), lowPass(5200)];
    const shower = endless(7, (value) => top(body(value) * 0.8 + low(value) * 0.4), random);
    const drop = () => {
      const sound = silence(0.03);
      const color = 1400 + random() * 3200;
      hiss(sound, { from: 0, length: 0.03, color, width: 3, loud: fade(0.2, 0.8) }, random);
      return sound;
    };
    return scatter(shower, 420, random, drop, () => 0.3 + random() * 0.9);
  },
  /** A low roar with crackles in it. */
  fire(random) {
    const body = bandPass(230, 0.6);
    const roar = shape(
      endless(7, body, random),
      (share) => 0.5 + 0.3 * wave(share, 3) + 0.2 * wave(share, 8, 0.4),
    );
    const crackle = () => {
      const sound = silence(0.035);
      const color = 900 + random() * 2600;
      hiss(sound, { from: 0, length: 0.035, color, width: 1.4, loud: fade(0.15, 0.85) }, random);
      return sound;
    };
    return scatter(roar, 150, random, crackle, () => 0.2 + random() ** 3 * 1.1);
  },
  /** Some crickets, each with its own tone and its own pace. */
  insects(random) {
    const sound = silence(8);
    const crickets = [
      { tone: 3900, times: 11, loud: 1 },
      { tone: 4350, times: 9, loud: 0.7 },
      { tone: 4700, times: 13, loud: 0.45 },
      { tone: 3500, times: 7, loud: 0.35 },
    ];
    for (const { tone, times, loud } of crickets) {
      const chirp = silence(0.22);
      for (const from of [0, 0.065, 0.13]) {
        const pitch = (share: number) => tone * (1 + 0.012 * share);
        sing(chirp, { from, length: 0.05, pitch, loud: fade(0.45, 0.55) }, random);
      }
      for (let index = 0; index < times; index++) {
        const at = ((index + random() * 0.18) / times) * sound.length;
        place(sound, chirp, Math.trunc(at), loud * (0.8 + random() * 0.2));
      }
    }
    return sound;
  },
  /** For disasters: deep, with a little of what a small loudspeaker can do. */
  rumble(random) {
    const [deep, middle] = [lowPass(80), bandPass(170, 0.9)];
    return shape(
      endless(7, (value) => deep(value) * 2 + middle(value) * 0.6, random),
      (share) => 0.6 + 0.25 * wave(share, 2) + 0.15 * wave(share, 9, 0.2),
    );
  },
};

/** Makes the endless sound. At its loudest moment, it is 1. */
export function makeBed(name: BedName): Float32Array {
  return level(BEDS[name](createRandom(BED_NAMES.indexOf(name) + 1)), 1);
}

/** The same sound half a round later, for the other ear. So it is all around. */
export function turned(sound: Float32Array): Float32Array {
  const half = sound.length >> 1;
  const result = new Float32Array(sound.length);
  result.set(sound.subarray(half));
  result.set(sound.subarray(0, half), sound.length - half);
  return result;
}
