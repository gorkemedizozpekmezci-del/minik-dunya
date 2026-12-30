import { cell } from './cells.ts';
import { MAX_PLANTS } from './limits.ts';
import { Draw, draw } from './random.ts';
import { Terrain, isFertile } from './terrain.ts';
import type { Weather, World } from './world.ts';

/** Growth is worked out in this fraction of a unit, and the rest is left to chance. */
const GROWTH_SCALE = 1_000_000;
const GROWTH = 2;
/** Seeds from elsewhere, so that a bare meadow grows again. */
const SEEDS = 8;
/** Berries grow this many times slower than grass. */
const BERRY_SLOWNESS = 3;
/** One out of so many burnt trees is green again after a tick. */
const TREE_PAUSE = 1500;

interface WeatherTraits {
  /** How long it lasts, unless it is clear. */
  ticks: number;
  /** In percent. */
  growth: number;
  thirst: number;
  fire: number;
  /**
   * A fire spreads over at most so many cells one after the other. Together with the time that a
   * cell burns, this means that every fire comes to an end, whatever grows again behind it.
   */
  reach: number;
}

const WEATHER: Record<Weather, WeatherTraits> = {
  clear: { ticks: 0, growth: 100, thirst: 100, fire: 70, reach: 24 },
  rain: { ticks: 400, growth: 400, thirst: 50, fire: 0, reach: 1 },
  drought: { ticks: 900, growth: 20, thirst: 150, fire: 180, reach: 60 },
};
export const thirstIn = (weather: Weather): number => WEATHER[weather].thirst;

/** How many percent of the fires go out in a tick of rain. */
const RAIN_ON_FIRE = 12;
/** Thinner grass does not burn. */
const DRY_GRASS = 30;
/** Where no fire is close. Up to `FIRE_SIGHT` cells away, the distance is known. */
export const NO_FIRE = 255;
const FIRE_SIGHT = 8;

export function setWeather(world: World, weather: Weather): void {
  if (weather === world.weather) return;
  world.weather = weather;
  world.weatherEnds = weather === 'clear' ? 0 : world.tick + WEATHER[weather].ticks;
  world.events.push({ kind: 'weather', weather });
}

/** Rain and drought pass by themselves. */
export function passWeather(world: World): void {
  if (world.weather !== 'clear' && world.tick >= world.weatherEnds) setWeather(world, 'clear');
}

export function growPlants(world: World, key: number): void {
  const { terrain, plants, fire, weather, settings } = world;
  const rate = Math.trunc((GROWTH * settings.growth * WEATHER[weather].growth) / 1000);
  for (let at = 0; at < plants.length; at++) {
    const amount = cell(plants, at);
    const kind = cell(terrain, at);
    if (kind === Terrain.burnt) {
      const pause = Math.trunc((TREE_PAUSE * 100) / WEATHER[weather].growth);
      if (draw(key, at, Draw.regrowth, pause) === 0) terrain[at] = Terrain.tree;
      continue;
    }
    if (amount >= MAX_PLANTS || !isFertile(kind) || cell(fire, at) > 0) continue;
    const speed = kind === Terrain.bush ? Math.trunc(rate / BERRY_SLOWNESS) : rate;
    const growth = speed * (amount + SEEDS) * (MAX_PLANTS - amount);
    if (draw(key, at, Draw.growth, GROWTH_SCALE) < growth) plants[at] = amount + 1;
  }
}

/** How easily a cell catches fire from its neighbor in a tick, out of 1000. */
function flammability({ terrain, plants }: World, at: number): number {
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
  embers = WEATHER[world.weather].reach,
): boolean {
  if (cell(world.fire, at) > 0 || flammability(world, at) === 0) return false;
  const kind = cell(world.terrain, at);
  const ticks = kind === Terrain.tree ? 36 : kind === Terrain.bush ? 22 : 12;
  world.fire[at] = ticks + draw(key, at, Draw.burning, 8);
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

/** Fire spreads from cell to cell. Water, sand and rocks stop it, because nothing burns there. */
export function burn(world: World, key: number): void {
  if (!world.blaze) return;
  const { fire, embers, terrain, plants, width, weather } = world;
  const spread = WEATHER[weather].fire;
  // First all that catches fire, then the fire itself. Otherwise it would be faster to one side.
  const next = new Map<number, number>();
  for (let at = 0; at < fire.length; at++) {
    const ticks = cell(fire, at);
    if (ticks === 0) continue;
    if (weather === 'rain' && draw(key, at, Draw.quench, 100) < RAIN_ON_FIRE) {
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
        const chance = flammability(world, to) * spread;
        if (draw(key, at * 4 + side, Draw.spread, 100_000) >= chance) return;
        next.set(to, Math.max(reach, next.get(to) ?? 0));
      });
    }
    fire[at] = ticks - 1;
    if (ticks > 1) continue;
    embers[at] = 0;
    plants[at] = 0;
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
  fire.forEach((ticks, at) => {
    if (ticks === 0) return;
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
