import { describe, expect, it } from 'vitest';
import type { Drawing } from './art.ts';
import { BEASTS, type Beast } from './beasts.ts';
import { eating, runAt, sleeping, standing, walkAt } from './rig.ts';

const PHASES = Array.from({ length: 12 }, (_, index) => index / 12);
const rigs = (Object.keys(BEASTS) as Beast[]).flatMap((species) =>
  (['adult', 'young'] as const).map((age) => ({ species, age, rig: BEASTS[species][age] })),
);
const sizeOf = (drawing: Drawing) => {
  const columns = drawing.flatMap((row) => [...row.matchAll(/[^.]/g)].map(({ index }) => index));
  return { width: Math.max(...columns) - Math.min(...columns) + 1, height: drawing.length };
};
/** How many pixels are in one drawing and not in the other, if both stand on the same ground. */
const changed = (one: Drawing, other: Drawing) => {
  const at = (drawing: Drawing, x: number, up: number) =>
    drawing[drawing.length - up]?.[x + ((drawing[0]?.length ?? 0) >> 1)] ?? '.';
  let count = 0;
  for (let up = 1; up <= 40; up++) {
    for (let x = -30; x < 30; x++) if (at(one, x, up) !== at(other, x, up)) count++;
  }
  return count;
};

describe.each(rigs)('the $age $species', ({ rig }) => {
  const still = standing(rig).drawing;

  it('always has a foot on the ground while it walks, and never changes its size much', () => {
    for (const phase of PHASES) {
      const { drawing } = walkAt(rig, phase);
      expect(drawing.at(-1)).toMatch(/[^.]/);
      expect(Math.abs(sizeOf(drawing).height - sizeOf(still).height)).toBeLessThanOrEqual(2);
      expect(Math.abs(sizeOf(drawing).width - sizeOf(still).width)).toBeLessThanOrEqual(6);
    }
  });

  it('moves without a jump, also from the end of a step to the next one', () => {
    for (const move of [walkAt, runAt]) {
      const pixels = still.join('').replaceAll('.', '').length;
      PHASES.forEach((phase, index) => {
        const next = PHASES[(index + 1) % PHASES.length] ?? 0;
        const difference = changed(move(rig, phase).drawing, move(rig, next).drawing);
        // Each pixel that moves is counted where it was and where it is.
        expect(difference / pixels).toBeLessThan(1.2);
      });
      expect(move(rig, 1).drawing).toEqual(move(rig, 0).drawing);
    }
  });

  it('lies lower than it stands, and bends down to eat', () => {
    expect(sleeping(rig, 0).drawing.length).toBeLessThan(still.length);
    expect(eating(rig, 0).drawing.length).toBeLessThanOrEqual(still.length);
  });
});

it('grown animals are larger than their young, and a bear is the widest of all', () => {
  const widest = Math.max(...rigs.map(({ rig }) => sizeOf(standing(rig).drawing).width));
  expect(sizeOf(standing(BEASTS.bear.adult).drawing).width).toBe(widest);
  for (const { adult, young } of Object.values(BEASTS)) {
    const [large, small] = [adult, young].map((rig) => sizeOf(standing(rig).drawing));
    expect(large?.width).toBeGreaterThan((small?.width ?? 0) * 1.4);
    expect(large?.height).toBeGreaterThan((small?.height ?? 0) * 1.3);
  }
});
