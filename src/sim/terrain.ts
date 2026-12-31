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
  /** A tree that a tornado has brought down. It becomes a tree again too. */
  fallen: 7,
} as const;
export const TERRAIN_KINDS = 8;

export function isWalkable(kind: number): boolean {
  return kind === Terrain.meadow || kind === Terrain.sand || kind === Terrain.bush;
}

/** Whether one can walk on the ground of a cell: it is not below a flood. */
export function isDry(
  { terrain, flood }: { terrain: Uint8Array; flood: Uint8Array },
  at: number,
): boolean {
  return isWalkable(cell(terrain, at)) && !(cell(flood, at) > 0);
}

/** Grass grows on meadows, berries on bushes, and nuts on trees. */
export function isFertile(kind: number): boolean {
  return kind === Terrain.meadow || kind === Terrain.bush || kind === Terrain.tree;
}

/** Something also grows in the water. Nothing of it can burn. */
export const canGrow = (kind: number): boolean => isFertile(kind) || kind === Terrain.water;

/** Visits the cells around one, without those that are not on the map. */
export function visitAround(
  { width, height }: { width: number; height: number },
  at: number,
  visit: (to: number) => void,
): void {
  const x = at % width;
  const y = Math.trunc(at / width);
  for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
    for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
      if (nx !== x || ny !== y) visit(ny * width + nx);
    }
  }
}

/** Whether there is a tree on one of the cells around. */
export function isNearTree(
  world: { terrain: Uint8Array; width: number; height: number },
  at: number,
): boolean {
  let near = false;
  visitAround(world, at, (to) => {
    near ||= world.terrain[to] === Terrain.tree;
  });
  return near;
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
 *
 * With `ice`, they walk over frozen cells to open water. Without it, those count as water. They also
 * drink from a `flood`.
 */
export function findWaterDistance(
  terrain: Uint8Array,
  width: number,
  height: number,
  ice?: Uint8Array,
  flood?: Uint8Array,
): Uint16Array {
  const distance = new Uint16Array(terrain.length).fill(NO_WATER);
  const queue: number[] = [];
  terrain.forEach((kind, at) => {
    const open = kind === Terrain.water && !(ice && cell(ice, at) > 0);
    if (!open && !(flood && cell(flood, at) > 0)) return;
    distance[at] = 0;
    queue.push(at);
  });
  for (let next = 0; next < queue.length; next++) {
    const at = queue[next] as number;
    const x = at % width;
    const add = (to: number) => {
      if (cell(distance, to) !== NO_WATER) return;
      // The only water without a distance is frozen.
      if (!isWalkable(cell(terrain, to)) && terrain[to] !== Terrain.water) return;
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
