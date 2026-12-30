import { cell } from './cells.ts';
import { Draw, draw } from './random.ts';
import { isWalkable } from './terrain.ts';
import type { World } from './world.ts';

const STEP_X = [1, 1, 0, -1, -1, -1, 0, 1] as const;
const STEP_Y = [0, 1, 1, 1, 0, -1, -1, -1] as const;

export interface Place {
  at: number;
  /** In steps. */
  distance: number;
  /** The neighboring cell on the way there. */
  first: number;
}

/** Steps between two cells if nothing is in the way. */
export function distanceBetween({ width }: World, a: number, b: number): number {
  return Math.max(
    Math.abs((a % width) - (b % width)),
    Math.abs(Math.trunc(a / width) - Math.trunc(b / width)),
  );
}

/**
 * All cells that an animal can reach within some steps, closest first, starting with its own. Ways
 * lead around water, rocks, trees and fire, and never between two of them diagonally.
 */
export function lookAround(world: World, key: number, who: number, reach: number): Place[] {
  const { width, height, terrain, fire } = world;
  const start = (world.byId.get(who) as { at: number }).at;
  const places: Place[] = [{ at: start, distance: 0, first: start }];
  // The square that it can reach, row by row.
  const side = reach * 2 + 1;
  const seen = new Uint8Array(side * side);
  const left = (start % width) - reach;
  const top = Math.trunc(start / width) - reach;
  seen[reach * side + reach] = 1;
  // Another direction comes first each time. Otherwise all animals would drift to one side.
  const turn = draw(key, who, Draw.direction, 8);
  const open = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < width &&
    y < height &&
    isWalkable(cell(terrain, y * width + x)) &&
    cell(fire, y * width + x) === 0;
  for (let next = 0; next < places.length; next++) {
    const { at, distance, first } = places[next] as Place;
    if (distance === reach) break;
    const x = at % width;
    const y = Math.trunc(at / width);
    for (let i = 0; i < 8; i++) {
      const direction = (turn + i) % 8;
      const nx = x + (STEP_X[direction] as number);
      const ny = y + (STEP_Y[direction] as number);
      const spot = (ny - top) * side + nx - left;
      if (seen[spot] === 1 || !open(nx, ny) || !open(nx, y) || !open(x, ny)) continue;
      seen[spot] = 1;
      const to = ny * width + nx;
      places.push({ at: to, distance: distance + 1, first: distance === 0 ? to : first });
    }
  }
  return places;
}
