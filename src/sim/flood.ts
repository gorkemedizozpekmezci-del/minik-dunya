import { cell } from './cells.ts';
import { watchWater } from './ice.ts';
import { putOut, watchFire } from './fire.ts';
import { Draw, draw } from './random.ts';
import { Terrain, isDry, isWalkable } from './terrain.ts';
import { STEPS, findRegions, keepsWays, stepFrom, takenCells } from './ways.ts';
import type { World } from './world.ts';

/** How long the water rises, and how long it takes to go back. In between, it stays. */
const RISE = 250;
const FALL = 350;
export const FLOOD_TICKS = 900;
/** The water rises and falls once in so many ticks. */
const PAUSE = 10;
/** The height of the water at its highest, in the same unit as that of the land. */
const HIGHEST = 520;

/** Further away from the water than this, the land is too high for any flood. */
const REACH = 6;
export const HIGH_LAND = 0xffff;
/** Where there is no water at all, rain fills the lowest places as if it were this far away. */
const HOLLOWS = 5;
/** There, land that is lower than this gets wet without any water next to it. */
const HOLLOW = 440;
/** So much of the land that belongs together can be below water, in percent. */
const SHARE = 25;
/** What the water leaves behind lets meadows bloom and grow faster, for as long as this. */
const SILT = 85;

/** How high the water stands. It rises evenly, stays, and goes back evenly. */
export function floodLevel({ disaster, tick }: Pick<World, 'disaster' | 'tick'>): number {
  if (disaster?.kind !== 'flood') return 0;
  const { since, until } = disaster;
  const rising = Math.trunc(((tick - since) * HIGHEST) / RISE);
  return Math.max(0, Math.min(HIGHEST, rising, Math.trunc(((until - tick) * HIGHEST) / FALL)));
}

const isFalling = ({ disaster, tick }: World) => tick > (disaster?.until ?? 0) - FALL;

/** Lets the water go back from now on, from where it stands. */
export function drainFlood(world: World): void {
  const { disaster, tick } = world;
  if (!disaster) return;
  const left = Math.trunc((floodLevel(world) * FALL + HIGHEST - 1) / HIGHEST);
  disaster.until = Math.min(disaster.until, tick + Math.max(1, left));
}

/**
 * How high the land is. The map has no heights of its own, so they come from how far away the water
 * is, and from chance: always the same ones for the same map.
 */
export function findHeights({ terrain, width }: Pick<World, 'terrain' | 'width'>): Uint16Array {
  const heights = new Uint16Array(terrain.length).fill(HIGH_LAND);
  const far = new Uint8Array(terrain.length).fill(terrain.includes(Terrain.water) ? 0 : HOLLOWS);
  const queue: number[] = [];
  terrain.forEach((kind, at) => {
    if (kind === Terrain.water) queue.push(at);
  });
  for (let next = 0; next < queue.length; next++) {
    const at = queue[next] as number;
    const x = at % width;
    const distance = cell(far, at) + 1;
    if (distance > REACH) break;
    for (const to of [
      x > 0 ? at - 1 : -1,
      x < width - 1 ? at + 1 : -1,
      at - width,
      at + width < terrain.length ? at + width : -1,
    ]) {
      if (to < 0 || terrain[to] === Terrain.water || cell(far, to) > 0) continue;
      far[to] = distance;
      queue.push(to);
    }
  }
  far.forEach((distance, at) => {
    if (distance === 0 || terrain[at] === Terrain.rock) return;
    const patch = Math.trunc(at / width / 4) * width + Math.trunc((at % width) / 4);
    heights[at] =
      (distance - 1) * 100 + draw(1, patch, Draw.height, 260) + draw(2, at, Draw.height, 60);
  });
  return heights;
}

/** To be called when a flood begins, and when the water of the map has changed. */
export function watchHeights(world: World): void {
  if (world.disaster?.kind === 'flood') world.heights.set(findHeights(world));
}

/** Whether the water would be over a cell by now if nobody was in its way. */
export function isSinking(world: World, at: number): boolean {
  return (
    world.disaster?.kind === 'flood' &&
    cell(world.heights, at) <= floodLevel(world) &&
    !isFalling(world)
  );
}

/**
 * Moves the water on. It never comes to a cell with a land animal, never takes more than a part of
 * any land, and never cuts one place off from another. So everyone can walk away from it.
 */
export function passFlood(world: World): void {
  if (world.tick % PAUSE !== 0) return;
  const { terrain, flood, heights } = world;
  const level = floodLevel(world);
  const parched = !terrain.includes(Terrain.water);
  let changed = false;
  for (let at = 0; at < flood.length; at++) {
    if (cell(flood, at) === 0 || cell(heights, at) <= level || !canDry(world, at)) continue;
    uncover(world, at);
    changed = true;
  }
  if (!isFalling(world)) {
    const { regions, sizes } = findRegions(world);
    const taken = takenCells(world, ['land']);
    const covered = sizes.map(() => 0);
    // The first number is for all of the land.
    const count = (region: number) => {
      if (region > 0) covered[region] = (covered[region] as number) + 1;
      covered[0] = (covered[0] as number) + 1;
    };
    const isFull = (region: number) =>
      ((covered[region] as number) + 1) * 100 > (sizes[region] as number) * SHARE;
    const low: number[] = [];
    for (let at = 0; at < flood.length; at++) {
      if (cell(flood, at) > 0) count(cell(regions, at));
      else if (cell(heights, at) <= level && isReached(world, at, parched)) low.push(at);
    }
    sizes[0] = terrain.reduce((sum, kind) => sum + (kind === Terrain.water ? 0 : 1), 0);
    low.sort((a, b) => cell(heights, a) - cell(heights, b) || a - b);
    for (const at of low) {
      const region = cell(regions, at);
      if (isFull(0) || isFull(region)) continue;
      if (isWalkable(cell(terrain, at)) && (taken.has(at) || !keepsWays(world, at))) continue;
      flood[at] = 1;
      if (cell(world.fire, at) > 0) putOut(world, at);
      count(region);
      if (world.disaster) world.disaster.count++;
      changed = true;
    }
  }
  if (!changed) return;
  watchWater(world);
  watchFire(world);
}

/** The water goes back from its edge, so that it never leaves an island behind. */
function canDry(world: World, at: number): boolean {
  if (!isWalkable(cell(world.terrain, at))) return true;
  for (let direction = 0; direction < STEPS.length; direction += 2) {
    const to = stepFrom(world, at, direction);
    if (to >= 0 && isDry(world, to)) return true;
  }
  return false;
}

/** The water comes from other water, or fills the lowest places first. */
function isReached(
  { terrain, flood, heights, width }: World,
  at: number,
  parched: boolean,
): boolean {
  if (terrain[at] === Terrain.water) return false;
  const x = at % width;
  const isWet = (to: number) => terrain[to] === Terrain.water || flood[to] === 1;
  if (x > 0 && isWet(at - 1)) return true;
  if (x < width - 1 && isWet(at + 1)) return true;
  if (isWet(at - width) || isWet(at + width)) return true;
  return parched && cell(heights, at) <= HOLLOW;
}

/** Lets the land dry at once. */
export function endFlood(world: World, fertile: boolean): void {
  const { flood } = world;
  if (!flood.some((wet) => wet > 0)) return;
  for (let at = 0; at < flood.length; at++) {
    if (cell(flood, at) === 0) continue;
    if (fertile) uncover(world, at);
    else flood[at] = 0;
  }
  watchWater(world);
}

function uncover({ terrain, flood, dug }: World, at: number): void {
  flood[at] = 0;
  if (terrain[at] === Terrain.meadow) dug[at] = Math.max(SILT, cell(dug, at));
}
