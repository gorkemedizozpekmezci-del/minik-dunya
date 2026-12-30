import { expect, it } from 'vitest';
import { readyWorld } from '../worlds/index.ts';
import { GOLDEN } from './golden.ts';
import { ENGINE_VERSION, createWorld, fingerprint, stepWorld } from './index.ts';

it('gives the world that this version of the engine always gave', () => {
  expect(ENGINE_VERSION).toBe(1);
  const world = createWorld(readyWorld('lakeside', 1));
  for (const golden of GOLDEN) {
    while (world.tick < golden.tick) stepWorld(world);
    expect({ tick: world.tick, fingerprint: fingerprint(world) }).toEqual(golden);
  }
});
