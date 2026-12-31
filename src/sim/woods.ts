import { cell } from './cells.ts';
import { watchWater } from './ice.ts';
import { distanceBetween } from './paths.ts';
import { visitNear } from './presence.ts';
import { Draw, draw } from './random.ts';
import { SPECIES } from './species.ts';
import { Terrain, isDry, visitAround } from './terrain.ts';
import type { Animal, World } from './world.ts';

/** Out of so many hidden nuts, one is forgotten. */
const FORGOTTEN = 6;
/** Burnt and fallen trees this close to a forgotten nut are the first to grow again. */
const REACH = 4;
const WOODS = [Terrain.tree, Terrain.burnt, Terrain.fallen];
/** New trees only come up where fewer of the land is wood than this, in percent. */
const WOODED = 12;

/**
 * Lets a forgotten nut become a tree, close to the animal that has hidden it: in the place of a burnt
 * one, or in the open. There it never closes a way, because one can always walk around it.
 */
export function plantTree(world: World, key: number, animal: Animal): void {
  if (draw(key, animal.id, Draw.sprout, FORGOTTEN) > 0) return;
  const { terrain, plants } = world;
  const burnt: number[] = [];
  terrain.forEach((kind, at) => {
    if (kind !== Terrain.burnt && kind !== Terrain.fallen) return;
    if (distanceBetween(world, animal.at, at) <= REACH) burnt.push(at);
  });
  const old = burnt[draw(key, animal.id, Draw.sprouting, Math.max(1, burnt.length))];
  if (old !== undefined) {
    terrain[old] = Terrain.tree;
    plants[old] = 0;
    return;
  }
  const open: number[] = [];
  visitAround(world, animal.at, (at) => {
    if (isOpen(world, at)) open.push(at);
  });
  const spot = open[draw(key, animal.id, Draw.sprouting, Math.max(1, open.length))];
  if (spot === undefined || covers(world, WOODS, WOODED)) return;
  terrain[spot] = Terrain.tree;
  plants[spot] = 0;
  world.dug[spot] = 0;
  watchWater(world);
}

/** One out of so many times that a flock looks for seeds, something new comes up. */
const SOWN = 10;
/** Bushes only where fewer of the land has them than this, in percent. */
const BUSHY = 9;
/** So long there are flowers. */
const FLOWERING = 85;

/** Lets birds spread the seeds of flowers and bushes on a meadow. Bushes are in nobody's way. */
export function sow(world: World, key: number, { id, at }: Animal): void {
  const { terrain, dug, fire } = world;
  if (terrain[at] !== Terrain.meadow || cell(fire, at) > 0 || cell(world.flood, at) > 0) return;
  const seed = draw(key, id, Draw.sow, SOWN);
  if (seed > 1) return;
  dug[at] = FLOWERING;
  if (seed > 0) return;
  let neighbors = 0;
  visitAround(world, at, (to) => {
    if (terrain[to] !== Terrain.meadow) neighbors++;
  });
  if (neighbors > 0 || covers(world, [Terrain.bush], BUSHY)) return;
  terrain[at] = Terrain.bush;
  dug[at] = 0;
}

/** Whether nothing stands on or around a meadow, and nobody is about to leave it. */
function isOpen(world: World, at: number): boolean {
  const { terrain, fire, crowd } = world;
  if (terrain[at] !== Terrain.meadow || cell(fire, at) > 0 || cell(crowd, at) > 0) return false;
  let [clear, left] = [true, false];
  visitAround(world, at, (to) => {
    if (!isDry(world, to)) clear = false;
  });
  if (!clear) return false;
  for (const species of SPECIES) {
    visitNear(world, species, at, 1, ({ from }) => {
      if (from === at) left = true;
    });
  }
  return !left;
}

/** Whether so many percent of the land are of some kinds. */
function covers({ terrain }: World, kinds: readonly number[], percent: number): boolean {
  let [land, found] = [0, 0];
  for (const kind of terrain) {
    if (kind !== Terrain.water) land++;
    if (kinds.includes(kind)) found++;
  }
  return found * 100 >= land * percent;
}
