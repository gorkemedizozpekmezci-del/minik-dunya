/**
 * The tools that all sounds are made of. They only write numbers into arrays: so a sound is the same in
 * every browser, needs no file, and can be tested without one.
 */

/** Samples in a second. Nothing here is higher than 9000 Hz. */
export const RATE = 24_000;

/** Seconds in which a sound comes and goes at least. Nothing begins or ends all at once. */
export const SWELL = 0.3;

export type Random = () => number;

/** From 0 up to 1. The same seed always gives the same sound. */
export function createRandom(seed: number): Random {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

export const silence = (seconds: number) => new Float32Array(Math.round(seconds * RATE));

/** Goes from 0 to 1 without a corner. */
export const ease = (share: number): number =>
  share <= 0 ? 0 : share >= 1 ? 1 : (1 - Math.cos(share * Math.PI)) / 2;

/** How loud something is between its beginning and its end. Both numbers are parts of the whole. */
export const fade =
  (rise: number, fall: number) =>
  (share: number): number =>
    ease(share / rise) * ease((1 - share) / fall);

export type Filter = (value: number) => number;

/** A filter of the second order. The numbers are those of the well-known cookbook of R. Bristow-Johnson. */
function createFilter(frequency: number, width: number, band: boolean): Filter {
  const angle = (2 * Math.PI * Math.min(frequency, RATE * 0.45)) / RATE;
  const alpha = Math.sin(angle) / (2 * width);
  const cos = Math.cos(angle);
  const scale = 1 / (1 + alpha);
  const [b0, b1, b2] = band
    ? [alpha * scale, 0, -alpha * scale]
    : [((1 - cos) / 2) * scale, (1 - cos) * scale, ((1 - cos) / 2) * scale];
  const [a1, a2] = [-2 * cos * scale, (1 - alpha) * scale];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return (value) => {
    const result = b0 * value + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, value, y1, result];
    return result;
  };
}
/** Lets the low part through. */
export const lowPass = (frequency: number): Filter => createFilter(frequency, 0.707, false);
/** Lets what is close to a frequency through. The larger `width`, the closer. */
export const bandPass = (frequency: number, width: number): Filter =>
  createFilter(frequency, width, true);

export interface Note {
  /** Seconds. */
  from: number;
  length: number;
  /** In Hz, over the length of the note, which goes from 0 to 1. */
  pitch: (share: number) => number;
  loud: (share: number) => number;
  /** How strong the tones above the first one are. */
  overtones?: readonly number[];
  /** How much of a breath there is in it, from 0 to 1. */
  breath?: number;
}

/** Adds a tone to a sound. */
export function sing(into: Float32Array, note: Note, random: Random): void {
  const { from, length, pitch, loud, overtones = [], breath = 0 } = note;
  const start = Math.round(from * RATE);
  const count = Math.round(length * RATE);
  const air = bandPass(pitch(0.5) * 2, 0.8);
  let phase = random();
  for (let index = 0; index < count; index++) {
    const at = start + index;
    if (at >= into.length) return;
    const share = index / count;
    const frequency = pitch(share);
    phase += frequency / RATE;
    let value = Math.sin(2 * Math.PI * phase);
    for (let next = 0; next < overtones.length; next++) {
      // What is too high for the rate would come back as another tone.
      if (frequency * (next + 2) > RATE * 0.4) break;
      value += (overtones[next] ?? 0) * Math.sin(2 * Math.PI * phase * (next + 2));
    }
    if (breath > 0) value = value * (1 - breath) + air(random() * 2 - 1) * breath * 3;
    into[at] = (into[at] ?? 0) + value * loud(share);
  }
}

export interface Hiss {
  from: number;
  length: number;
  /** What it sounds like: its middle in Hz, and how narrow it is. */
  color: number;
  width: number;
  loud: (share: number) => number;
}

/** Adds noise to a sound. */
export function hiss(into: Float32Array, noise: Hiss, random: Random): void {
  const start = Math.round(noise.from * RATE);
  const count = Math.round(noise.length * RATE);
  const filter = bandPass(noise.color, noise.width);
  for (let index = 0; index < count && start + index < into.length; index++) {
    const value = filter(random() * 2 - 1) * noise.loud(index / count);
    into[start + index] = (into[start + index] ?? 0) + value;
  }
}

/**
 * Noise that can be played over and over without a seam: the filter goes around twice, so that it is
 * at the beginning what it was at the end.
 */
export function endless(seconds: number, filter: Filter, random: Random): Float32Array {
  const noise = silence(seconds).map(() => random() * 2 - 1);
  for (const value of noise) filter(value);
  return noise.map(filter);
}

/** Puts a short sound into an endless one, around its end if need be. */
export function place(into: Float32Array, sound: Float32Array, at: number, loud: number): void {
  sound.forEach((value, index) => {
    const next = (at + index) % into.length;
    into[next] = (into[next] ?? 0) + value * loud;
  });
}

/** Makes a sound as loud as wanted, measured at its loudest moment. */
export function level(sound: Float32Array, peak: number): Float32Array {
  const most = sound.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  return most === 0 ? sound : sound.map((value) => (value / most) * peak);
}

/** Lets a sound come up and go away slowly. */
export function swell(sound: Float32Array): Float32Array {
  const length = SWELL * RATE;
  return sound.map(
    (value, index) => value * ease(index / length) * ease((sound.length - 1 - index) / length),
  );
}
