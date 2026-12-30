import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { fingerprint, replay, stepWorld } from './index.ts';
import { anyActions, anySetup, findFaults } from './testing.ts';

const TICKS = 60;

it('stays in order whatever a user does, and does it again in the same way', async () => {
  await fc.assert(
    fc.property(anySetup, anyActions, (setup, actions) => {
      const log = actions.sort((a, b) => a.tick - b.tick);
      const run = () => {
        const world = replay(setup, log, TICKS, (moving) => {
          stepWorld(moving);
          expect(findFaults(moving)).toEqual([]);
        });
        expect(world.interventions).toEqual(log);
        return fingerprint(world);
      };
      expect(run()).toBe(run());
    }),
    { numRuns: 60 },
  );
});
