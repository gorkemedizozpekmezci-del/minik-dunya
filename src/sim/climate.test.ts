import { describe, expect, it } from 'vitest';
import { applyAction } from './actions.ts';
import { daylightAt, isNight, overYear, seasonAt } from './calendar.ts';
import { firstWind, isSnowy, snowLine, temperatureAt } from './climate.ts';
import {
  DAYS_PER_YEAR,
  TICKS_PER_DAY,
  TICKS_PER_SEASON,
  TICKS_PER_YEAR,
  Terrain,
  createTerrain,
  stepWorld,
  type World,
  type WorldEvent,
} from './index.ts';
import { DEFAULT_SETTINGS } from './settings.ts';
import { findWaterDistance } from './terrain.ts';
import { at, makeEmpty } from './testing.ts';
import { addAnimal } from './world.ts';

const WINTER = 3 * TICKS_PER_SEASON;
/** A world without animals at some time, as if it had been still until then. */
function makeAt(tick: number, overrides: Partial<World> = {}): World {
  return Object.assign(makeEmpty(), { tick }, overrides);
}
function run(world: World, ticks: number): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    stepWorld(world);
    events.push(...world.events);
  }
  return events;
}

describe('the calendar', () => {
  it('has eight days of two minutes in a year of four seasons', () => {
    expect([TICKS_PER_DAY, DAYS_PER_YEAR, TICKS_PER_YEAR]).toEqual([1200, 8, 9600]);
    expect([0, 2399, 2400, 4800, 7200, 9599, 9600].map(seasonAt)).toEqual([
      'spring',
      'spring',
      'summer',
      'autumn',
      'winter',
      'winter',
      'spring',
    ]);
  });

  it('gets dark and light again slowly, once a day', () => {
    expect([0, 719, 780, 840, 1079, 1140, 1200].map(daylightAt)).toEqual([
      100, 100, 50, 0, 0, 50, 100,
    ]);
    expect([0, 1000, 2200].map(isNight)).toEqual([false, true, true]);
    for (let tick = 0; tick < 2 * TICKS_PER_DAY; tick++) {
      expect(Math.abs(daylightAt(tick + 1) - daylightAt(tick))).toBeLessThanOrEqual(1);
    }
  });

  it('goes evenly from one season to the next', () => {
    const curve = [10, 30, 10, -10] as const;
    expect([1200, 2400, 3600, 6000, 7200, 8400, 9600].map((tick) => overYear(tick, curve))).toEqual(
      [10, 20, 30, 10, 0, -10, 0],
    );
  });
});

describe('the climate', () => {
  it('is warm in summer, freezes in winter, and follows the weather', () => {
    expect(temperatureAt(3600, 'clear')).toBeGreaterThan(20);
    for (let hour = 0; hour < TICKS_PER_DAY / 2; hour += 100) {
      expect(temperatureAt(8400 + hour, 'clear')).toBeLessThan(0);
      expect(temperatureAt(2400 + hour, 'clear')).toBeGreaterThan(5);
      expect(temperatureAt(8400 + hour, 'rain')).toBeGreaterThan(0);
      expect(temperatureAt(3600 + hour, 'snow')).toBeLessThan(0);
    }
  });

  it('brings rain and snow by itself, but not in the first minute', () => {
    const first = run(makeAt(0), 600).filter(({ kind }) => kind === 'weather');
    expect(first).toEqual([]);
    const seen = { spring: 0, summer: 0, autumn: 0, winter: 0 };
    for (let seed = 1; seed <= 4; seed++) {
      const world = makeEmpty({ seed });
      for (const event of run(world, TICKS_PER_YEAR)) {
        if (event.kind !== 'weather' || event.weather === 'clear') continue;
        // Nobody asked for a drought.
        expect(event.weather).toMatch(/rain|snow/);
        const season = seasonAt(world.tick);
        seen[season]++;
      }
    }
    const total = Object.values(seen).reduce((sum, count) => sum + count);
    expect(total).toBeGreaterThan(12);
    expect(total).toBeLessThan(60);
  });

  it('snows at the beginning of every winter, and all of it is gone in spring', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const world = makeEmpty({ seed });
      world.tick = WINTER - 1;
      const events = run(world, 500);
      expect(events).toContainEqual({ kind: 'season', season: 'winter' });
      expect(events).toContainEqual({ kind: 'weather', weather: 'snow', before: 'clear' });
      expect(world.snow).toBeGreaterThan(800);
      const white = [...world.terrain.keys()].filter((cell) => isSnowy(world, cell));
      expect(white.length).toBeGreaterThan(2000);
      // Never on the water.
      expect(isSnowy(world, at(32, 20))).toBe(false);
      run(world, TICKS_PER_SEASON + 700);
      expect(world.snow).toBe(0);
    }
  });

  it('lets snow come and go cell by cell, always in the same order', () => {
    const lines = Array.from({ length: 64 * 40 }, (_, cell) => snowLine(cell, 64));
    expect(Math.min(...lines)).toBeGreaterThan(0);
    expect(Math.max(...lines)).toBeLessThan(1000);
    const early = lines.filter((line) => line < 420).length;
    expect(early).toBeGreaterThan(64 * 40 * 0.3);
    expect(early).toBeLessThan(64 * 40 * 0.7);
  });

  it('has a wind that turns and changes one step at a time', () => {
    // Storms bring a wind of their own.
    const world = makeEmpty({ settings: { ...DEFAULT_SETTINGS, arrivals: 0, disasters: 0 } });
    expect(world).toMatchObject(firstWind(1));
    const strengths = new Set<number>();
    const directions = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const { windDirection, windStrength } = world;
      run(world, 100);
      const turn = Math.abs(world.windDirection - windDirection);
      expect(Math.min(turn, 8 - turn)).toBeLessThanOrEqual(1);
      expect(Math.abs(world.windStrength - windStrength)).toBeLessThanOrEqual(1);
      strengths.add(world.windStrength);
      directions.add(world.windDirection);
    }
    expect([...strengths].sort()).toEqual([0, 1, 2, 3]);
    expect(directions.size).toBe(8);
  });

  it('makes the land wet and dry', () => {
    const world = makeAt(3000, { moisture: 400 });
    applyAction(world, { kind: 'weather', weather: 'rain' });
    run(world, 200);
    expect(world.moisture).toBe(1000);
    applyAction(world, { kind: 'weather', weather: 'drought' });
    run(world, 400);
    expect(world.moisture).toBe(0);
    applyAction(world, { kind: 'weather', weather: 'clear' });
    run(world, 30);
    expect(world.moisture).toBeGreaterThan(0);
  });

  it('lets the grass grow slowly in winter, but never stops it', () => {
    const grown = (tick: number) => {
      const world = makeAt(tick, { weather: 'clear' });
      world.plants.forEach((amount, cell) => (world.plants[cell] = amount > 0 ? 20 : 0));
      const before = world.plants.reduce((sum, amount) => sum + amount, 0);
      run(world, 100);
      return world.plants.reduce((sum, amount) => sum + amount, 0) - before;
    };
    const [spring, winter] = [grown(1210), grown(8410)];
    expect(winter).toBeGreaterThan(spring / 8);
    expect(winter).toBeLessThan(spring / 3);
  });
});

describe('hunger and thirst', () => {
  it('starving animals still leave for the water in time', () => {
    // Bare land in winter, far away from the only water.
    const world = makeAt(7300, {
      terrain: createTerrain('small', (x) => (x > 60 ? Terrain.water : Terrain.meadow)),
    });
    world.plants.fill(0);
    world.waterDistance.set(findWaterDistance(world.terrain, world.width, world.height));
    const rabbit = addAnimal(world, 'rabbit', at(20, 20), {
      food: 3000,
      water: 5000,
      breedsAt: 1e6,
    });
    for (let tick = 0; tick < 1000 && rabbit.water < 9000; tick++) {
      rabbit.food = 1500;
      stepWorld(world);
    }
    expect(world.byId.has(rabbit.id)).toBe(true);
    expect(rabbit.water).toBeGreaterThanOrEqual(9000);
  });
});

describe('at night', () => {
  it('grazers sleep until the morning, and hunters are up', () => {
    const asleep = { rabbit: 0, fox: 0 };
    for (const species of ['rabbit', 'fox'] as const) {
      const world = makeAt(700);
      const animal = addAnimal(world, species, at(24, 20), { rest: 7000, breedsAt: 1e6 });
      for (let tick = 0; tick < 380; tick++) {
        stepWorld(world);
        if (animal.activity === 'rest') asleep[species]++;
      }
    }
    expect(asleep.rabbit).toBeGreaterThan(200);
    expect(asleep.fox).toBe(0);
  });
});
