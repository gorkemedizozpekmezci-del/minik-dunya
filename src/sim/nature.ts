import { cell } from './cells.ts';
import { growthIn } from './climate.ts';
import { MAX_PLANTS } from './limits.ts';
import { Draw, draw } from './random.ts';
import { Terrain, canGrow } from './terrain.ts';
import type { World } from './world.ts';

/** Growth is worked out in this fraction of a unit, and the rest is left to chance. */
const GROWTH_SCALE = 1_000_000;
const GROWTH = 2;
/** Seeds from elsewhere, so that a bare meadow grows again. */
const SEEDS = 8;
/** Berries, nuts and water plants grow this many times slower than grass, and grass where boars have dug faster. */
const BERRY_SLOWNESS = 3;
const NUT_SLOWNESS = 2;
const WATER_SLOWNESS = 2;
/** In percent. */
const DUG_GROWTH = 150;
/** Dug ground is a little more as it was before once in so many ticks. */
const DUG_PAUSE = 9;
/** One out of so many burnt and fallen trees is green again after a tick. */
const TREE_PAUSE = 3000;

export function growPlants(world: World, key: number): void {
  const { terrain, plants, dug, fire, settings } = world;
  const nature = growthIn(world);
  const rate = Math.trunc((GROWTH * settings.growth * nature) / 1000);
  const pause = Math.trunc((TREE_PAUSE * 100) / nature);
  const settles = world.tick % DUG_PAUSE === 0;
  for (let at = 0; at < plants.length; at++) {
    const amount = cell(plants, at);
    const kind = cell(terrain, at);
    if (kind === Terrain.burnt || kind === Terrain.fallen) {
      if (draw(key, at, Draw.regrowth, pause) === 0) terrain[at] = Terrain.tree;
      continue;
    }
    const holes = cell(dug, at);
    if (holes > 0 && settles) dug[at] = holes - 1;
    if (amount >= MAX_PLANTS || !canGrow(kind) || cell(fire, at) > 0) continue;
    if (cell(world.flood, at) > 0) continue;
    let speed = rate;
    if (kind === Terrain.bush) speed = Math.trunc(rate / BERRY_SLOWNESS);
    else if (kind === Terrain.tree) speed = Math.trunc(rate / NUT_SLOWNESS);
    else if (kind === Terrain.water) speed = Math.trunc(rate / WATER_SLOWNESS);
    else if (holes > 0) speed = Math.trunc((rate * DUG_GROWTH) / 100);
    const growth = speed * (amount + SEEDS) * (MAX_PLANTS - amount);
    if (draw(key, at, Draw.growth, GROWTH_SCALE) < growth) plants[at] = amount + 1;
  }
}
