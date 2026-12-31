import { cell } from './cells.ts';
import { daylightAt, overYear, seasonAt, type YearCurve } from './calendar.ts';
import { TICKS_PER_SEASON } from './limits.ts';
import { Draw, draw, tickKey } from './random.ts';
import { Terrain } from './terrain.ts';
import type { DisasterKind, Weather, World } from './world.ts';

/** Snow and moisture go from 0 to this. */
export const MOST = 1000;

/** There are eight directions, clockwise. The wind blows towards the first one, the east, with 0. */
export const WIND_DIRECTIONS = 8;
/** Calm, light, strong and stormy. */
export const WIND_STRENGTHS = 4;

interface WeatherTraits {
  /** How long it lasts when a user calls it, unless it is clear. */
  ticks: number;
  /** In percent. */
  growth: number;
  thirst: number;
}

const WEATHER: Record<Weather, WeatherTraits> = {
  clear: { ticks: 0, growth: 100, thirst: 100 },
  rain: { ticks: 400, growth: 300, thirst: 50 },
  drought: { ticks: 900, growth: 20, thirst: 150 },
  snow: { ticks: 400, growth: 100, thirst: 80 },
};

/** In degrees. */
const WARMTH: YearCurve = [11, 23, 10, -8];
const NIGHT_COLD = 3;

/** Below 0, water freezes and snow stays. */
export function temperatureAt(tick: number, weather: Weather): number {
  const usual = overYear(tick, WARMTH) - NIGHT_COLD + Math.trunc((daylightAt(tick) * 6) / 100);
  if (weather === 'drought') return usual + 6;
  // It never rains ice, and it never snows in the heat.
  if (weather === 'rain') return Math.max(2, usual - 4);
  return weather === 'snow' ? Math.min(-2, usual) : usual;
}

/** Whether what is frozen melts. */
export function isThawing({ tick, weather }: Pick<World, 'tick' | 'weather'>): boolean {
  return temperatureAt(tick, weather) > 0;
}

/** In percent. Winter leaves enough for everyone who lives through it. */
const SEASON_GROWTH: YearCurve = [130, 100, 75, 30];
export const growthIn = ({ tick, weather }: World): number =>
  Math.trunc((WEATHER[weather].growth * overYear(tick, SEASON_GROWTH)) / 100);
export const thirstIn = (weather: Weather): number => WEATHER[weather].thirst;

export function setWeather(world: World, weather: Weather, ticks = WEATHER[weather].ticks): void {
  const { weather: before } = world;
  if (weather === before) return;
  world.weather = weather;
  world.weatherEnds = weather === 'clear' ? 0 : world.tick + ticks;
  world.events.push({ kind: 'weather', weather, before });
}

/** The weather that comes and goes with a disaster. Nobody has to be told about it. */
export function bringWeather(world: World, weather: Weather, until: number): void {
  world.weather = weather;
  world.weatherEnds = until;
}

/** So often there may be rain or snow, with these chances in percent. */
const SHOWER_PAUSE = 300;
const SHOWERS = { spring: 22, summer: 10, autumn: 24, winter: 40 } as const;
/** Nothing falls in the first minute of a world. */
const FIRST_SHOWER = 600;

/** Every weather passes by itself, and from time to time there is rain or snow. */
export function passWeather(world: World, key: number): void {
  const { tick, weather } = world;
  if (tick % TICKS_PER_SEASON === 0) world.events.push({ kind: 'season', season: seasonAt(tick) });
  if (weather !== 'clear') {
    if (tick >= world.weatherEnds) setWeather(world, 'clear');
    return;
  }
  if (tick < FIRST_SHOWER || tick % SHOWER_PAUSE !== SHOWER_PAUSE / 2) return;
  const season = seasonAt(tick);
  // Every winter begins with snow.
  const first = season === 'winter' && tick % TICKS_PER_SEASON < SHOWER_PAUSE;
  if (!first && draw(key, 0, Draw.shower, 100) >= SHOWERS[season]) return;
  const cold = season === 'winter' || temperatureAt(tick, 'clear') <= 0;
  setWeather(world, cold ? 'snow' : 'rain', 250 + draw(key, 1, Draw.shower, 250));
}

const WIND_PAUSE = 100;
/** Out of 100, for calm, light and strong wind. The rest is for a storm. */
const WIND_SHARES = [20, 65, 90] as const;

const STORMY: readonly DisasterKind[] = ['storm', 'blizzard', 'tornado'];
/** Whether a disaster has a wind of its own. */
export const isStormy = ({ disaster }: World): boolean =>
  disaster !== null && STORMY.includes(disaster.kind);

/** The wind turns and changes one step at a time. */
export function blowWind(world: World, key: number): void {
  if (world.tick % WIND_PAUSE !== 0 || isStormy(world)) return;
  const turn = draw(key, 0, Draw.wind, 8);
  if (turn < 2) {
    const step = turn === 0 ? 1 : WIND_DIRECTIONS - 1;
    world.windDirection = (world.windDirection + step) % WIND_DIRECTIONS;
  }
  if (draw(key, 1, Draw.wind, 3) > 0) return;
  const wanted = draw(key, 2, Draw.wind, 100);
  const next = WIND_SHARES.filter((share) => wanted >= share).length;
  world.windStrength += Math.sign(next - world.windStrength);
}

/** The wind that a world begins with. */
export function firstWind(seed: number): Pick<World, 'windDirection' | 'windStrength'> {
  return {
    windDirection: draw(tickKey(seed, 0), 3, Draw.wind, WIND_DIRECTIONS),
    windStrength: 1,
  };
}

const MOISTURE: YearCurve = [500, 380, 520, 800];
export const usualMoisture = (tick: number): number => overYear(tick, MOISTURE);

const towards = (value: number, goal: number, step: number) =>
  value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);

/** Rain and snow make a land wet, and it takes a while until it is dry again. */
export function soak(world: World): void {
  const { tick, weather } = world;
  if (weather === 'clear') world.moisture = towards(world.moisture, usualMoisture(tick), 1);
  else world.moisture = towards(world.moisture, weather === 'drought' ? 0 : MOST, 3);

  const depth = world.disaster?.kind === 'blizzard' ? 8 : 4;
  if (weather === 'snow') world.snow = Math.min(MOST, world.snow + depth);
  else {
    const warmth = temperatureAt(tick, weather);
    if (warmth > 0) world.snow = Math.max(0, world.snow - Math.min(4, 1 + Math.trunc(warmth / 3)));
  }
}

/**
 * How much snow there has to be until a cell is white. It is the same in every world, and cells that
 * are close to each other turn white one after the other.
 */
export function snowLine(at: number, width: number): number {
  const patch = Math.trunc(at / width / 3) * width + Math.trunc((at % width) / 3);
  return 40 + draw(1, patch, Draw.snow, 440) + draw(2, at, Draw.snow, 320);
}

export function isSnowy({ snow, terrain, width }: World, at: number): boolean {
  return snow > 0 && cell(terrain, at) !== Terrain.water && snow > snowLine(at, width);
}
