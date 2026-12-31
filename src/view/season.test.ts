import { describe, expect, it } from 'vitest';
import { TICKS_PER_SEASON, TICKS_PER_YEAR, Terrain } from '../sim/index.ts';
import { Wardrobe, isSnowy, leavesOf, type Leaves } from './dress.ts';
import { INKS, TIP, inkOf } from './ground.ts';
import { inkStep, inksAt, toBytes } from './palette.ts';

const map = { width: 40, height: 30 };
const cells = map.width * map.height;
const AUTUMN = 2 * TICKS_PER_SEASON;
const WINTER = 3 * TICKS_PER_SEASON;

describe('the colors of the ground', () => {
  it('are those of spring at first, and others in every season', () => {
    expect(inksAt(0).slice(0, TIP)).toEqual(INKS.slice(0, TIP));
    expect(inksAt(TICKS_PER_YEAR)).toEqual(inksAt(0));
    const starts = [0, 1, 2, 3].map((season) => inksAt(season * TICKS_PER_SEASON).join());
    expect(new Set(starts).size).toBe(4);
    for (const inks of [inksAt(3000), inksAt(7000)]) {
      expect(inks).toHaveLength(INKS.length);
      expect(inks.every((ink) => /^#[\da-f]{6}$/.test(ink))).toBe(true);
      // The tip of a blade has the color of the rest of it.
      expect(inks.slice(TIP, TIP + 5)).toEqual(inks.slice(5, 10));
      for (const name of ['water', 'foam', 'sand', 'snow', 'ice'] as const) {
        expect(inks[inkOf(name)]).toBe(INKS[inkOf(name)]);
      }
    }
  });

  it('hide flowers from autumn on, and what lies below trees in all other seasons', () => {
    const thickGrass = 4;
    const isSeen = (name: Parameters<typeof inkOf>[0], season: number) => {
      const inks = inksAt(season * TICKS_PER_SEASON);
      return inks[inkOf(name)] !== inks[thickGrass];
    };
    const seasons = [0, 1, 2, 3];
    for (const name of ['petal', 'pink', 'blue', 'pollen'] as const) {
      expect(seasons.map((season) => isSeen(name, season))).toEqual([true, true, false, false]);
    }
    for (const name of ['cap', 'stem', 'litter'] as const) {
      expect(seasons.map((season) => isSeen(name, season))).toEqual([false, false, true, false]);
    }
  });

  it('change in small steps, and the same step always has the same ones', () => {
    let before = inksAt(0);
    let steps = 0;
    for (let tick = 1; tick <= TICKS_PER_YEAR; tick++) {
      const now = inksAt(tick);
      if (inkStep(tick) === inkStep(tick - 1)) expect(now).toEqual(before);
      else steps++;
      now.forEach((ink, index) => {
        const last = toBytes(before[index] ?? '');
        const apart = toBytes(ink).map((part, at) => Math.abs(part - (last[at] ?? 0)));
        // Flowers are small, and may come a bit sooner.
        if (Math.max(...apart) > (index < inkOf('water') ? 6 : 13))
          throw new Error(`Ink ${String(index)} jumps at ${String(tick)}`);
      });
      before = now;
    }
    expect(steps).toBe(64);
  });
});

describe('what the seasons do to each cell', () => {
  const woods = new Uint8Array(cells).fill(Terrain.tree);
  const leavesAt = (tick: number) => {
    const wardrobe = new Wardrobe(map);
    wardrobe.update(woods, tick, 0, () => undefined);
    const counts: Record<Leaves, number> = { green: 0, golden: 0, red: 0, bare: 0 };
    for (const dress of wardrobe.dresses) counts[leavesOf(dress)]++;
    return counts;
  };

  it('trees turn golden or red in autumn, are bare in winter, and green again in spring', () => {
    for (const tick of [0, 3000, AUTUMN]) expect(leavesAt(tick).green).toBe(cells);
    const { green, golden, red, bare } = leavesAt(AUTUMN + 500);
    expect(green).toBeGreaterThan(cells / 4);
    expect(golden).toBeGreaterThan(red);
    expect(red).toBeGreaterThan(cells / 20);
    expect(bare).toBe(0);
    expect(leavesAt(WINTER + 100).bare).toBe(cells);
    const late = leavesAt(TICKS_PER_YEAR - 300);
    expect(late.green + late.bare).toBe(cells);
    expect(Math.min(late.green, late.bare)).toBeGreaterThan(cells / 4);
  });

  it('snow comes and goes cell by cell, never on water, and every change is told once', () => {
    const terrain = new Uint8Array(cells).fill(Terrain.meadow);
    terrain[5] = Terrain.water;
    const wardrobe = new Wardrobe(map);
    const known = new Uint8Array(cells);
    const update = (snow: number) => {
      wardrobe.update(terrain, WINTER, snow, (at, before) => {
        expect(before).toBe(known[at]);
        known[at] = wardrobe.dresses[at] ?? 0;
      });
      expect(known).toEqual(wardrobe.dresses);
      return known.filter(isSnowy).length;
    };
    const [none, some, all, less] = [update(0), update(500), update(1000), update(500)];
    expect([none, all]).toEqual([0, cells - 1]);
    expect(some).toBe(less);
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThan(cells);
  });
});
