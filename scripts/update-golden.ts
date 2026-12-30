/**
 * Writes the fingerprints of the opening world. Only for changes of the engine that are meant, and
 * after a release only together with a higher `ENGINE_VERSION`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createWorld, fingerprint, stepWorld } from '../src/sim/index.ts';
import { GOLDEN } from '../src/sim/golden.ts';
import { readyWorld } from '../src/worlds/index.ts';

const file = new URL('../src/sim/golden.ts', import.meta.url);
const world = createWorld(readyWorld('lakeside', 1));
let code = readFileSync(file, 'utf8');
for (const golden of GOLDEN) {
  while (world.tick < golden.tick) stepWorld(world);
  code = code.replace(golden.fingerprint, fingerprint(world));
}
writeFileSync(file, code);
