import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY, daylightAt } from '../sim/index.ts';
import { CELL } from './camera.ts';
import { FireLights, ambientOf, fireflyLight, flameAt, goldAt, type Light } from './lights.ts';

/** How bright a tone looks, from 0 to 1. */
const brightness = (tone: readonly number[]) =>
  [0.2126, 0.7152, 0.0722].reduce((sum, part, at) => sum + part * (tone[at] ?? 0) ** 2.2, 0);

describe('the light of the sky', () => {
  it('is white by day, blue at night and golden when the sun is low', () => {
    expect(ambientOf(0, 0, 0)).toEqual([1, 1, 1]);
    const [red, , blue] = ambientOf(1, 0, 0);
    expect(blue).toBeGreaterThan(red * 1.4);
    const [warm, , cold] = ambientOf(0.1, 1, 0);
    expect(warm).toBeGreaterThan(cold * 1.4);
    // Clouds take most of the gold away.
    expect(ambientOf(0, 1, 1)[2]).toBeGreaterThan(0.85);
  });

  it('never takes so much away that nobody can be seen', () => {
    for (let dark = 0; dark <= 1; dark += 0.05) {
      for (const gold of [0, 0.5, 1]) {
        const ambient = ambientOf(dark, gold, 0);
        expect(Math.min(...ambient)).toBeGreaterThan(0.3);
        expect(Math.max(...ambient)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('is golden twice a day, and changes slowly', () => {
    const golds = Array.from({ length: TICKS_PER_DAY + 1 }, (_, tick) => goldAt(tick));
    expect(golds[300]).toBe(0);
    expect(golds[960]).toBe(0);
    expect(golds[0]).toBe(golds[TICKS_PER_DAY]);
    const peaks = golds.filter((gold, tick) => gold === 1 && golds[tick + 1] !== 1);
    expect(peaks).toHaveLength(2);
    for (let tick = 1; tick <= TICKS_PER_DAY; tick++) {
      const [before, now] = [tick - 1, tick].map((at) =>
        brightness(ambientOf(1 - daylightAt(at) / 100, goldAt(at), 0)),
      );
      // At five times the speed there are 50 ticks in a second, so this takes a second at least.
      expect(Math.abs((now ?? 0) - (before ?? 0))).toBeLessThan(0.02);
    }
  });
});

describe('the light of fires', () => {
  const WIDTH = 20;
  const burning = (...cells: number[]) => {
    const fires = new Map<number, Set<number>>();
    for (const at of cells) {
      const row = Math.floor(at / WIDTH);
      fires.set(row, (fires.get(row) ?? new Set()).add(at));
    }
    return fires;
  };
  const shining = (lights: FireLights, from = 0, to = 20) => {
    const list: Light[] = [];
    lights.each(from, to, (light) => list.push(light));
    return list;
  };
  const strengths = (lights: FireLights) => shining(lights).map(({ strength }) => strength);

  it('is there at once in a world that is opened, and comes slowly in all others', () => {
    const opened = new FireLights(WIDTH);
    expect(opened.fade(burning(45), 0.01)).toBe(true);
    const [full = 0] = strengths(opened);
    expect(full).toBeGreaterThan(0.9);
    expect(opened.fade(burning(45), 0.01)).toBe(false);

    const lights = new FireLights(WIDTH);
    lights.fade(burning(), 0.02);
    let before = 0;
    for (let image = 0; image < 60; image++) {
      lights.fade(burning(45), 0.02);
      const [now = 0] = strengths(lights);
      expect(now).toBeGreaterThanOrEqual(before);
      expect(now - before).toBeLessThan(0.05);
      before = now;
    }
    expect(before).toBe(full);
    // It goes as slowly as it has come, and then it is forgotten.
    for (let image = 0; image < 60; image++) {
      lights.fade(burning(), 0.02);
      const [now = 0] = strengths(lights);
      expect(before - now).toBeLessThan(0.05);
      before = now;
    }
    expect(strengths(lights)).toEqual([]);
    expect(lights.fade(burning(), 0.02)).toBe(false);
  });

  it('is where the flames are, and only of those rows that someone asks for', () => {
    const lights = new FireLights(WIDTH);
    lights.fade(burning(45, 205), 1);
    const [near, ...others] = shining(lights, 0, 5);
    expect(others).toEqual([]);
    const flame = flameAt(45, WIDTH);
    expect(near?.x).toBe(flame.x);
    expect(Math.abs((near?.y ?? 0) - flame.y)).toBeLessThan(CELL / 2);
    expect(shining(lights, 10, 11)).toHaveLength(1);
  });

  it('does not add up without end where a whole wood burns', () => {
    const wood = Array.from({ length: WIDTH * 20 }, (_, at) => at);
    const lights = new FireLights(WIDTH);
    lights.fade(burning(...wood), 1);
    const single = new FireLights(WIDTH);
    single.fade(burning(210), 1);
    const [one = 0] = strengths(single);
    const middle = shining(lights).filter(({ x, y }) => x > 100 && x < 220 && y > 100 && y < 220);
    expect(middle.length).toBeGreaterThan(40);
    for (const { strength } of middle) expect(strength).toBeLessThan(one / 3);
  });
});

it('a firefly is a small light', () => {
  const { radius, strength } = fireflyLight(3, 4, 1);
  expect(radius).toBeLessThan(CELL * 1.5);
  expect(strength).toBeLessThan(0.7);
});
