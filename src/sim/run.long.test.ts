import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createWorld, fingerprint, stepWorld, type WorldSetup } from './index.ts';
import { anySetup, findFaults, makeSetup } from './testing.ts';

const TICKS = 60;

function fingerprints(setup: WorldSetup, ticks: number): string[] {
  const world = createWorld(setup);
  const all = [fingerprint(world)];
  while (world.tick < ticks) {
    stepWorld(world);
    all.push(fingerprint(world));
  }
  return all;
}

describe('a world', () => {
  it('is the same every time, tick by tick', () => {
    const first = fingerprints(makeSetup(), 1500);
    expect(fingerprints(makeSetup(), 1500)).toEqual(first);
    // Every tick changes something.
    expect(new Set(first).size).toBe(1501);
  });

  it('is the same every time for any setup, and does not change the setup', async () => {
    await fc.assert(
      fc.property(anySetup, (setup) => {
        const before = structuredClone(setup);
        const first = fingerprints(setup, TICKS);
        expect(setup).toEqual(before);
        expect(fingerprints(setup, TICKS)).toEqual(first);
      }),
      { numRuns: 40 },
    );
  });

  it('is another one with another seed', () => {
    expect(fingerprints(makeSetup({ seed: 1 }), 0)).not.toEqual(
      fingerprints(makeSetup({ seed: 2 }), 0),
    );
  });

  it('never leaves its limits, whatever the setup is', async () => {
    await fc.assert(
      fc.property(anySetup, (setup) => {
        const world = createWorld(setup);
        while (world.tick < TICKS) {
          stepWorld(world);
          expect(findFaults(world)).toEqual([]);
        }
      }),
      { numRuns: 100 },
    );
  });
});
