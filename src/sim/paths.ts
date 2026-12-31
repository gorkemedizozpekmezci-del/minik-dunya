import { cell } from './cells.ts';
import { Draw, draw } from './random.ts';
import { canBe } from './habitat.ts';
import { isDry } from './terrain.ts';
import { TRAITS } from './species.ts';
import type { Animal, World } from './world.ts';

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
 * lead around fire and all places where it cannot be, and never between two of them diagonally. Ice is
 * only a way on land while it does not melt. With a `goal`, it is the last one if it can be reached.
 */
export function lookAround(
  world: World,
  key: number,
  who: number,
  reach: number,
  goal = -1,
): Place[] {
  const { width, height, fire, thawing } = world;
  const { at: start, species } = world.byId.get(who) as Animal;
  // Nobody walks onto melting ice.
  const dry = thawing && TRAITS[species].lives === 'land';
  const places: Place[] = [{ at: start, distance: 0, first: start }];
  if (start === goal) return places;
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
    (dry ? isDry(world, y * width + x) : canBe(world, species, y * width + x)) &&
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
      if (to === goal) return places;
    }
  }
  return places;
}

/** Nothing is in the way of birds. */
function flyTo(world: World, at: number, reach: number, goal: number): Place | undefined {
  const { width } = world;
  const distance = distanceBetween(world, at, goal);
  if (distance > reach) return undefined;
  const right = Math.sign((goal % width) - (at % width));
  const down = Math.sign(Math.trunc(goal / width) - Math.trunc(at / width));
  return { at: goal, distance, first: at + down * width + right };
}

/** The way to a cell, or `undefined` if it is out of reach. */
export function findWay(
  world: World,
  key: number,
  who: number,
  reach: number,
  goal: number,
): Place | undefined {
  const { at, species } = world.byId.get(who) as Animal;
  if (TRAITS[species].lives === 'air') return flyTo(world, at, reach, goal);
  const last = lookAround(world, key, who, reach, goal).at(-1);
  return last?.at === goal ? last : undefined;
}
