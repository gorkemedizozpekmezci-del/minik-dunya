import { cell } from './cells.ts';
import { isThawing, temperatureAt } from './climate.ts';
import { Draw, draw } from './random.ts';
import { TRAITS } from './species.ts';
import { NO_WATER, Terrain, findWaterDistance, isDry, isWalkable } from './terrain.ts';
import type { World } from './world.ts';

/** Ice comes and goes once in so many ticks. */
const PAUSE = 10;
/** Water freezes up to so many steps away from the land. */
const SHALLOW = 2;
/** One out of so many cells never freezes, so that there are always places to drink. */
const HOLES = 6;

export type Ground = Pick<World, 'terrain' | 'ice' | 'flood'>;

/** The cells next to one, without those that are not on the map. */
function sidesOf(at: number, width: number, cells: number): number[] {
  const x = at % width;
  const sides: number[] = [];
  if (x < width - 1) sides.push(at + 1);
  if (at + width < cells) sides.push(at + width);
  if (x > 0) sides.push(at - 1);
  if (at >= width) sides.push(at - width);
  return sides;
}

/** Whether a land animal can stand there: on the ground or on ice. */
export function isFirm(ground: Ground, at: number): boolean {
  return isDry(ground, at) || cell(ground.ice, at) > 0;
}

/**
 * The shortest way over the ice to the land, from one side of a cell to the next. It begins with `at`
 * and ends on the land. `null` if there is none.
 */
export function wayAshore(ground: Ground & Pick<World, 'width'>, at: number): number[] | null {
  const before = new Map([[at, at]]);
  for (const here of before.keys()) {
    if (isDry(ground, here)) {
      const way = [here];
      for (let next = here; next !== at; way.unshift(next)) next = before.get(next) as number;
      return way;
    }
    for (const to of sidesOf(here, ground.width, ground.terrain.length)) {
      if (!before.has(to) && isFirm(ground, to)) before.set(to, here);
    }
  }
  return null;
}

/** Works out again how far it is to the water. While ice melts, animals drink from it. */
export function watchWater(world: World): void {
  const { terrain, ice, flood, width, height, waterDistance, thawing } = world;
  const frozen = thawing ? undefined : ice;
  waterDistance.set(findWaterDistance(terrain, width, height, frozen, flood));
}

/** To be called when it may have become warmer or colder. */
export function watchThaw(world: World): void {
  const thawing = isThawing(world);
  if (thawing === world.thawing) return;
  world.thawing = thawing;
  if (world.ice.some((frozen) => frozen > 0)) watchWater(world);
}

/** Lets shallow water freeze and melt again. */
export function passIce(world: World, key: number): void {
  watchThaw(world);
  if (world.tick % PAUSE !== 0) return;
  const warmth = temperatureAt(world.tick, world.weather);
  const changed = world.thawing ? melt(world, key, warmth) : freeze(world, key, warmth);
  if (changed) watchWater(world);
}

function freeze(world: World, key: number, warmth: number): boolean {
  const { terrain, ice, width } = world;
  const chance = Math.min(30, -warmth * 4);
  if (chance === 0) return false;
  let changed = false;
  for (let at = 0; at < terrain.length; at++) {
    if (terrain[at] !== Terrain.water || cell(ice, at) > 0) continue;
    if (!isShallow(world, at) || draw(3, at, Draw.ice, HOLES) === 0) continue;
    if (draw(key, at, Draw.ice, 100) >= chance) continue;
    const sides = sidesOf(at, width, terrain.length);
    // Ice grows from the shore. The last water that can be reached from somewhere never freezes.
    if (!sides.some((to) => isFirm(world, to))) continue;
    if (!sides.some((to) => terrain[to] === Terrain.water && ice[to] === 0)) continue;
    ice[at] = 1;
    changed = true;
  }
  return changed;
}

function isShallow({ terrain, width, height }: World, at: number): boolean {
  const x = at % width;
  const y = Math.trunc(at / width);
  for (let dy = -SHALLOW; dy <= SHALLOW; dy++) {
    const reach = SHALLOW - Math.abs(dy);
    for (let dx = -reach; dx <= reach; dx++) {
      if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height) continue;
      if (isWalkable(cell(terrain, at + dy * width + dx))) return true;
    }
  }
  return false;
}

/**
 * Ice melts, except where a land animal still needs it to get to the shore. Nobody goes onto melting ice,
 * and whoever is on it leaves at once. So it does not last.
 */
function melt(world: World, key: number, warmth: number): boolean {
  const { ice } = world;
  if (!ice.some((frozen) => frozen > 0)) return false;
  const needed = new Set<number>();
  for (const { at, from, species } of world.animals) {
    if (TRAITS[species].lives !== 'land') continue;
    needed.add(from);
    if (cell(ice, at) > 0) for (const step of wayAshore(world, at) ?? []) needed.add(step);
  }
  const chance = Math.min(40, 8 + warmth * 3);
  let changed = false;
  for (let at = 0; at < ice.length; at++) {
    if (cell(ice, at) === 0 || needed.has(at)) continue;
    if (draw(key, at, Draw.ice, 100) >= chance) continue;
    ice[at] = 0;
    changed = true;
  }
  return changed;
}

/** After a user has changed the map: no ice without water next to it, however long the way is. */
export function mendIce(world: World): void {
  const { ice, terrain, width, height } = world;
  if (!ice.some((frozen) => frozen > 0)) return;
  const distance = findWaterDistance(terrain, width, height, ice);
  ice.forEach((frozen, at) => {
    if (frozen > 0 && cell(distance, at) === NO_WATER) ice[at] = 0;
  });
}
