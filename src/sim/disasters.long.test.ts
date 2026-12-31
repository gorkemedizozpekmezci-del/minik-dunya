import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyAction } from './actions.ts';
import { cell } from './cells.ts';
import { isSound } from './soundness.ts';
import { stepWorld } from './step.ts';
import { isDry } from './terrain.ts';
import { anySetup, findFaults } from './testing.ts';
import { findRegions } from './ways.ts';
import { DISASTERS, createWorld, takeSnapshot, type World } from './world.ts';

/**
 * Whether all dry land that belonged together before the last change still does, and some of each
 * part is left. Not since the beginning: a rock may move into a dead end and further on. What it
 * leaves behind is then on the other side of it, but nobody can have been there.
 */
function waysAreOpen(world: World, terrain: World['terrain']): boolean {
  const { regions, sizes } = findRegions({ ...world, terrain });
  const parts = new Map<number, Set<number>>();
  const seen = new Set<number>();
  for (let first = 0; first < regions.length; first++) {
    if (seen.has(first) || !isDry(world, first)) continue;
    const queue = [first];
    seen.add(first);
    for (const here of queue) {
      const x = here % world.width;
      for (const to of [here - 1, here + 1, here - world.width, here + world.width]) {
        if (to < 0 || to >= regions.length || seen.has(to) || !isDry(world, to)) continue;
        if (Math.abs((to % world.width) - x) > 1) continue;
        seen.add(to);
        queue.push(to);
      }
    }
    // Rocks that have moved away may have opened new places.
    const old = new Set(queue.map((here) => cell(regions, here)).filter((region) => region > 0));
    for (const region of old) parts.set(region, (parts.get(region) ?? new Set()).add(first));
  }
  return sizes.every((_, region) => region === 0 || parts.get(region)?.size === 1);
}

describe('anything that a disaster does', () => {
  it('leaves every way open, whatever the map is like', async () => {
    await fc.assert(
      fc.property(
        anySetup,
        fc.constantFrom(...DISASTERS),
        fc.nat({ max: 2559 }),
        (setup, kind, i) => {
          const settings = { ...setup.settings, disasters: 0 };
          const world = createWorld({ ...setup, settings });
          applyAction(world, { kind: 'disaster', disaster: kind, at: i });
          let terrain = world.terrain.slice();
          while (world.disaster) {
            stepWorld(world);
            const hasChanged = world.terrain.some((kind, at) => kind !== terrain[at]);
            if (!hasChanged && world.tick % 40 !== 0) continue;
            expect(findFaults(world)).toEqual([]);
            expect(isSound(takeSnapshot(world))).toBe(true);
            expect(waysAreOpen(world, terrain)).toBe(true);
            terrain = world.terrain.slice();
          }
          applyAction(world, { kind: 'undo' });
          expect(findFaults(world)).toEqual([]);
        },
      ),
      { numRuns: 40 },
    );
  });
});
