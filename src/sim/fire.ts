import { cell } from './cells.ts';
import { MOST, WIND_DIRECTIONS, isSnowy } from './climate.ts';
import { Draw, draw } from './random.ts';
import { Terrain } from './terrain.ts';
import type { Weather, World } from './world.ts';

/**
 * Fire has a clock of its own that beats once in so many ticks. That makes it slow. A smaller chance
 * to spread would not do: a little less and every fire goes out, a little more and all of it burns.
 */
const BEAT = 8;

/** In percent, for usual ground and when it is as dry as it can be. */
const HEAT = 72;
const DROUGHT_HEAT = 180;
/** Between these, moisture makes no difference. */
const DRY = 250;
const WET = 660;

/**
 * A fire spreads over at most so many cells one after the other. Together with the time that a cell
 * burns, this means that every fire comes to an end, whatever grows again behind it.
 */
const REACH: Record<Weather, number> = { clear: 24, rain: 1, drought: 60, snow: 1 };
/** No fire takes more of the land, in percent. */
const SHARE: Record<Weather, number> = { clear: 12, rain: 12, drought: 25, snow: 12 };

/** Where the cells around one are, as directions of the wind: left, right, above and below. */
const SIDES = [4, 0, 6, 2] as const;
/** By the strength of the wind, how well fire spreads with it, across and against it, in percent. */
const WIND = [
  [100, 100, 100, 100, 100],
  [140, 120, 100, 75, 60],
  [190, 150, 95, 50, 30],
  [240, 180, 90, 30, 12],
] as const;

/** How many percent of the fires go out in a beat of rain or snow. */
const RAIN_ON_FIRE = 12;
/** Thinner grass does not burn. */
const DRY_GRASS = 30;
/** Where no fire is close. Up to `FIRE_SIGHT` cells away, the distance is known. */
export const NO_FIRE = 255;
const FIRE_SIGHT = 8;

/** How easily a cell catches fire from its neighbor in a tick, out of 1000. */
function flammability(world: World, at: number): number {
  const { terrain, plants } = world;
  if (isSnowy(world, at) || cell(world.flood, at) > 0) return 0;
  const kind = cell(terrain, at);
  if (kind === Terrain.tree) return 55;
  if (kind === Terrain.bush) return 60;
  const grass = cell(plants, at);
  return kind === Terrain.meadow && grass >= DRY_GRASS ? 20 + Math.trunc(grass / 2) : 0;
}

/** Sets a cell on fire if there is something to burn. */
export function ignite(
  world: World,
  key: number,
  at: number,
  embers = REACH[world.weather],
): boolean {
  if (cell(world.fire, at) > 0 || flammability(world, at) === 0) return false;
  const kind = cell(world.terrain, at);
  const beats = kind === Terrain.tree ? 36 : kind === Terrain.bush ? 22 : 12;
  world.fire[at] = beats + draw(key, at, Draw.burning, 8);
  world.embers[at] = embers;
  if (!world.blaze) {
    world.blaze = { at, burnt: 0 };
    world.events.push({ kind: 'fire', at });
  }
  world.blaze.burnt++;
  return true;
}

export function putOut(world: World, at: number): void {
  world.fire[at] = 0;
  world.embers[at] = 0;
}

/** How well a fire spreads, in percent of its usual strength. Wet ground slows it down. */
function heatOf({ weather, moisture }: World): number {
  if (weather === 'rain' || weather === 'snow') return 0;
  if (moisture < DRY) return HEAT + Math.trunc(((DRY - moisture) * (DROUGHT_HEAT - HEAT)) / DRY);
  if (moisture < WET) return HEAT;
  return HEAT - Math.trunc(((moisture - WET) * HEAT) / (MOST - WET));
}

/** A fire gets weaker when it has burnt a large part of the land, until it does not spread at all. */
function strengthLeft({ terrain, blaze, weather }: World): number {
  const land = terrain.reduce((count, kind) => count + (kind === Terrain.water ? 0 : 1), 0);
  const limit = Math.max(20, Math.trunc((land * SHARE[weather]) / 100));
  const left = limit - (blaze?.burnt ?? 0);
  return Math.min(100, Math.max(0, Math.trunc((left * 200) / limit)));
}

/** Fire spreads from cell to cell. Water, sand and rocks stop it, because nothing burns there. */
export function burn(world: World, key: number): void {
  if (!world.blaze || world.tick % BEAT !== 0) return;
  const { fire, embers, terrain, plants, dug, width, weather, windDirection } = world;
  const wind = WIND[world.windStrength] as (typeof WIND)[number];
  const heat = heatOf(world) * strengthLeft(world);
  const spread = SIDES.map((side) => {
    const turn = Math.abs(side - windDirection);
    const angle = Math.min(turn, WIND_DIRECTIONS - turn);
    return Math.trunc((heat * (wind[angle] as number)) / 10_000);
  });
  // First all that catches fire, then the fire itself. Otherwise it would be faster to one side.
  const next = new Map<number, number>();
  for (let at = 0; at < fire.length; at++) {
    const beats = cell(fire, at);
    if (beats === 0) continue;
    if (
      (weather === 'rain' || weather === 'snow') &&
      draw(key, at, Draw.quench, 100) < RAIN_ON_FIRE
    ) {
      // Saved by the rain.
      putOut(world, at);
      continue;
    }
    const reach = cell(embers, at) - 1;
    if (reach > 0) {
      const x = at % width;
      const around = [
        x > 0 ? at - 1 : -1,
        x < width - 1 ? at + 1 : -1,
        at - width,
        at + width < fire.length ? at + width : -1,
      ];
      around.forEach((to, side) => {
        if (to < 0 || cell(fire, to) > 0) return;
        const chance = flammability(world, to) * (spread[side] as number);
        if (draw(key, at * 4 + side, Draw.spread, 100_000) >= chance) return;
        next.set(to, Math.max(reach, next.get(to) ?? 0));
      });
    }
    fire[at] = beats - 1;
    if (beats > 1) continue;
    embers[at] = 0;
    plants[at] = 0;
    dug[at] = 0;
    if (terrain[at] === Terrain.tree) terrain[at] = Terrain.burnt;
  }
  for (const [to, reach] of next) ignite(world, key, to, reach);
  watchFire(world);
}

/** Finds out how far away the fire is from everywhere, and whether it is over. */
export function watchFire(world: World): void {
  const { fire, fireDistance, width, height } = world;
  if (!world.blaze) return;
  fireDistance.fill(NO_FIRE);
  const queue: number[] = [];
  fire.forEach((beats, at) => {
    if (beats === 0) return;
    fireDistance[at] = 0;
    queue.push(at);
  });
  if (queue.length === 0) {
    const { at, burnt } = world.blaze;
    world.blaze = null;
    world.events.push({ kind: 'fireEnded', at, count: burnt });
    return;
  }
  for (let next = 0; next < queue.length; next++) {
    const at = queue[next] as number;
    const distance = cell(fireDistance, at) + 1;
    if (distance > FIRE_SIGHT) break;
    const x = at % width;
    const y = Math.trunc(at / width);
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
        const to = ny * width + nx;
        if (cell(fireDistance, to) !== NO_FIRE) continue;
        fireDistance[to] = distance;
        queue.push(to);
      }
    }
  }
}
