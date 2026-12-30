import { cell } from './cells.ts';
import { WORLD_SIZES, cellCount, type WorldSize } from './limits.ts';

export const Terrain = {
  meadow: 0,
  water: 1,
  sand: 2,
  rock: 3,
  tree: 4,
  bush: 5,
  /** What is left of a tree after a fire. It becomes a tree again. */
  burnt: 6,
} as const;
export const TERRAIN_KINDS = 7;

export function isWalkable(kind: number): boolean {
  return kind === Terrain.meadow || kind === Terrain.sand || kind === Terrain.bush;
}

/** Grass grows on meadows, and berries on bushes. */
export function isFertile(kind: number): boolean {
  return kind === Terrain.meadow || kind === Terrain.bush;
}

/** Draws a map, cell by cell. */
export function createTerrain(
  size: WorldSize,
  kindAt: (x: number, y: number) => number = () => Terrain.meadow,
): Uint8Array {
  const { width } = WORLD_SIZES[size];
  return Uint8Array.from({ length: cellCount(size) }, (_, index) =>
    kindAt(index % width, Math.trunc(index / width)),
  );
}

/** Where the way to water is not known, because there is none. */
export const NO_WATER = 0xffff;

/**
 * How many steps it is from each cell to the closest water, around all obstacles. Animals that are
 * thirsty only have to go where the number is smaller.
 */
export function findWaterDistance(terrain: Uint8Array, width: number, height: number): Uint16Array {
  const distance = new Uint16Array(terrain.length).fill(NO_WATER);
  const queue: number[] = [];
  terrain.forEach((kind, at) => {
    if (kind !== Terrain.water) return;
    distance[at] = 0;
    queue.push(at);
  });
  for (let next = 0; next < queue.length; next++) {
    const at = queue[next] as number;
    const x = at % width;
    const add = (to: number) => {
      if (cell(distance, to) !== NO_WATER || !isWalkable(cell(terrain, to))) return;
      distance[to] = cell(distance, at) + 1;
      queue.push(to);
    };
    if (x > 0) add(at - 1);
    if (x < width - 1) add(at + 1);
    if (at >= width) add(at - width);
    if (at < width * (height - 1)) add(at + width);
  }
  return distance;
}
