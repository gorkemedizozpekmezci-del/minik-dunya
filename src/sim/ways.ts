import { cell } from './cells.ts';
import { isFirm } from './ice.ts';
import { TRAITS, type Habitat } from './species.ts';
import { isDry, isWalkable } from './terrain.ts';
import type { World } from './world.ts';

/** One step into each of the eight directions, clockwise from the east. */
export const STEPS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

/** The cell one step away in a direction, or -1 outside of the map. */
export function stepFrom(
  { width, height }: Pick<World, 'width' | 'height'>,
  at: number,
  direction: number,
): number {
  const [dx, dy] = STEPS[direction % STEPS.length] as (typeof STEPS)[number];
  const x = (at % width) + dx;
  const y = Math.trunc(at / width) + dy;
  return x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x;
}

/**
 * Whether all ways on land stay as they are when a cell is closed: whoever could walk from one place
 * to another one still can, now and when all ice has melted. That is so if all the cells beside it
 * are connected around it. A cell that stands alone is never closed.
 */
export function keepsWays(world: World, at: number): boolean {
  const ring = STEPS.map((_, direction) => stepFrom(world, at, direction));
  const dry = ring.map((to) => to >= 0 && isDry(world, to));
  return isLinked(dry) && isLinked(ring.map((to) => to >= 0 && isFirm(world, to)));
}

/** Directions with an even number are beside a cell, the others are only at its corners. */
function isLinked(ring: readonly boolean[]): boolean {
  let beside = 0;
  let links = 0;
  for (let direction = 0; direction < ring.length; direction += 2) {
    if (!ring[direction]) continue;
    beside++;
    if (ring[direction + 1] && ring[(direction + 2) % ring.length]) links++;
  }
  return beside > 0 && beside - links <= 1;
}

/** Where all animals of some habitats are, and where they are just coming from. */
export function takenCells(world: World, habitats: readonly Habitat[]): Set<number> {
  const taken = new Set<number>();
  for (const { species, from, at } of world.animals) {
    if (habitats.includes(TRAITS[species].lives)) taken.add(from).add(at);
  }
  return taken;
}

/** All land that one can walk on, also below a flood, in parts that belong together. 0 is the rest. */
export function findRegions(world: World): { regions: Uint16Array; sizes: number[] } {
  const { terrain, width } = world;
  const regions = new Uint16Array(terrain.length);
  const sizes = [0];
  for (let start = 0; start < terrain.length; start++) {
    if (cell(regions, start) > 0 || !isWalkable(cell(terrain, start))) continue;
    const region = sizes.length;
    const queue = [start];
    regions[start] = region;
    for (let next = 0; next < queue.length; next++) {
      const at = queue[next] as number;
      const x = at % width;
      for (const to of [
        x > 0 ? at - 1 : -1,
        x < width - 1 ? at + 1 : -1,
        at - width,
        at + width < terrain.length ? at + width : -1,
      ]) {
        if (to < 0 || cell(regions, to) > 0 || !isWalkable(cell(terrain, to))) continue;
        regions[to] = region;
        queue.push(to);
      }
    }
    sizes.push(queue.length);
  }
  return { regions, sizes };
}
