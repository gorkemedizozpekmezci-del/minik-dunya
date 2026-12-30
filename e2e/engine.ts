import { createWorld, fingerprint, stepWorld } from '../src/sim/index.ts';
import { readyWorld } from '../src/worlds/index.ts';

/** The state of the opening world after some ticks, in the browser that runs this. */
export function fingerprints(ticks: number[]): string[] {
  const world = createWorld(readyWorld('lakeside', 1));
  return ticks.map((tick) => {
    while (world.tick < tick) stepWorld(world);
    return fingerprint(world);
  });
}
