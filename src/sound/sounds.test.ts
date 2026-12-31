import { describe, expect, it } from 'vitest';
import { BED_NAMES, makeBed, turned } from './beds.ts';
import {
  RATE,
  SWELL,
  createRandom,
  endless,
  hiss,
  level,
  lowPass,
  silence,
  sing,
  swell,
} from './synth.ts';
import { VARIANTS, VOICE_NAMES, makeVoice } from './voices.ts';

const loudest = (sound: Float32Array) =>
  sound.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
/** The largest step from one sample to the next. A click is a very large one. */
const steepest = (sound: Float32Array) =>
  sound.reduce(
    (most, value, index) => Math.max(most, Math.abs(value - (sound[index - 1] ?? value))),
    0,
  );
const middleOf = (sound: Float32Array) =>
  sound.reduce((sum, value) => sum + value, 0) / sound.length;

describe('the calls', () => {
  it.each(VOICE_NAMES)('of the %s come up and go away slowly', (name) => {
    for (let variant = 0; variant < VARIANTS; variant++) {
      const sound = makeVoice(name, variant);
      expect(sound.every(Number.isFinite)).toBe(true);
      expect(loudest(sound)).toBeCloseTo(1, 5);
      expect(sound.length / RATE).toBeGreaterThan(3 * SWELL);
      expect(sound.length / RATE).toBeLessThan(6);
      expect(sound[0]).toBeCloseTo(0, 6);
      expect(sound.at(-1)).toBeCloseTo(0, 6);
      // In the first and the last tenth of a second, there is almost nothing yet.
      const tenth = RATE / 10;
      expect(loudest(sound.subarray(0, tenth))).toBeLessThan(0.3);
      expect(loudest(sound.subarray(-tenth))).toBeLessThan(0.3);
      expect(Math.abs(middleOf(sound))).toBeLessThan(0.01);
    }
  });

  it('are the same everywhere, but have more than one way to sound', () => {
    expect(makeVoice('songbird', 1)).toEqual(makeVoice('songbird', 1));
    expect(makeVoice('songbird', 1)).not.toEqual(makeVoice('songbird', 0));
  });
});

describe('the sounds that go on', () => {
  it.each(BED_NAMES)('%s has no seam', (name) => {
    const sound = makeBed(name);
    expect(sound.every(Number.isFinite)).toBe(true);
    expect(loudest(sound)).toBeCloseTo(1, 5);
    // From the end to the beginning, it is not a larger step than elsewhere.
    expect(Math.abs((sound[0] ?? 0) - (sound.at(-1) ?? 0))).toBeLessThanOrEqual(steepest(sound));
    expect(Math.abs(middleOf(sound))).toBeLessThan(0.01);
  });

  it('are half a round later in the other ear', () => {
    expect([...turned(Float32Array.of(1, 2, 3, 4))]).toEqual([3, 4, 1, 2]);
    expect([...turned(Float32Array.of(1, 2, 3))]).toEqual([2, 3, 1]);
  });
});

describe('the tools', () => {
  it('make noise that fits to itself', () => {
    const random = createRandom(1);
    // This one is so slow that a seam would be easy to see.
    const sound = level(endless(2, lowPass(20), random), 1);
    expect(Math.abs((sound[0] ?? 0) - (sound.at(-1) ?? 0))).toBeLessThan(0.02);
  });

  it('never write behind the end', () => {
    const sound = silence(0.1);
    const loud = () => 1;
    sing(sound, { from: 0.05, length: 1, pitch: () => 440, loud }, createRandom(1));
    hiss(sound, { from: 0.05, length: 1, color: 500, width: 1, loud }, createRandom(1));
    expect(sound).toHaveLength(RATE / 10);
    expect(sound.every(Number.isFinite)).toBe(true);
  });

  it('leave out tones that are too high for the rate', () => {
    const make = (overtones: number[]) => {
      const sound = silence(0.1);
      const note = { from: 0, length: 0.1, pitch: () => 6000, loud: () => 1, overtones };
      sing(sound, note, createRandom(1));
      return sound;
    };
    expect(make([1, 1])).toEqual(make([]));
  });

  it('can do with silence', () => {
    expect(loudest(level(swell(silence(1)), 1))).toBe(0);
  });
});
