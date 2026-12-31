import { describe, expect, it } from 'vitest';
import {
  DISASTERS,
  SPECIES,
  TICKS_PER_SEASON,
  WEATHERS,
  WIND_STRENGTHS,
  type DisasterKind,
  type Species,
} from '../sim/index.ts';
import type { Cover, Place, Surroundings } from '../view/surroundings.ts';
import { BED_NAMES } from './beds.ts';
import { Mixer, REST, mixBeds, type Call } from './mixer.ts';
import { createRandom } from './synth.ts';

const cover = (share: number, side = 0): Cover => ({ share, side });
const middle: Place = { side: 0, distance: 0 };
const everyone = new Map<Species, Place>(SPECIES.map((species) => [species, middle]));
const quiet: Surroundings = {
  tick: 100,
  near: 1,
  water: cover(0),
  trees: cover(0),
  meadow: cover(1),
  fire: cover(0),
  weather: 'clear',
  wind: 0,
  dark: 0,
  disaster: null,
  lightning: null,
  animals: new Map(),
};
const beds = (around: Partial<Surroundings>) => mixBeds({ ...quiet, ...around }).beds;
const during = (kind: DisasterKind, place = middle): Partial<Surroundings> => ({
  disaster: { kind, ...place },
});
const SUMMER = TICKS_PER_SEASON * 1.5;
const WINTER = TICKS_PER_SEASON * 3.5;

/** What is called within some seconds. */
function listen(around: Partial<Surroundings>, seconds: number, seed = 1) {
  const mixer = new Mixer(createRandom(seed));
  const calls: (Call & { at: number })[] = [];
  for (let now = 0; now < seconds; now += 0.25) {
    for (const call of mixer.mix({ ...quiet, ...around }, now).calls)
      calls.push({ ...call, at: now });
  }
  return calls;
}

describe('the sounds that go on', () => {
  it('follow what is on the screen', () => {
    expect(beds({}).water.loud).toBe(0);
    expect(beds({ water: cover(0.3) }).water.loud).toBeGreaterThan(0.05);
    expect(beds({ fire: cover(20) }).fire.loud).toBeGreaterThan(beds({ fire: cover(2) }).fire.loud);
    expect(beds({ weather: 'rain' }).rain.loud).toBeGreaterThan(0.1);
    expect(beds({ weather: 'snow' }).rain.loud).toBe(0);
    expect(beds({ wind: 3 }).wind.loud).toBeGreaterThan(beds({ wind: 0 }).wind.loud * 3);
    expect(beds({ trees: cover(0.4) }).wind.loud).toBeGreaterThan(beds({}).wind.loud);
  });

  it('are clearer from close by, and come from where they are', () => {
    const [close, far] = [1, 0].map((near) => beds({ near, water: cover(0.3), fire: cover(9) }));
    expect(close?.water.loud).toBeGreaterThan((far?.water.loud ?? 0) * 3);
    expect(close?.fire.loud).toBeGreaterThan((far?.fire.loud ?? 0) * 3);
    // From high above, it is not silent.
    expect(far?.wind.loud).toBeGreaterThan(0);
    expect(beds({ water: cover(0.3, -0.8) }).water.side).toBeLessThan(-0.4);
    expect(beds({ water: cover(0.3, 1) }).water.side).toBeLessThan(0.8);
  });

  it('have crickets only on calm nights when it is warm', () => {
    const night = { dark: 1, tick: SUMMER };
    expect(beds(night).insects.loud).toBeGreaterThan(0.03);
    expect(beds({ ...night, dark: 0 }).insects.loud).toBe(0);
    expect(beds({ ...night, weather: 'rain' }).insects.loud).toBe(0);
    expect(beds({ ...night, tick: WINTER }).insects.loud).toBe(0);
  });

  it('let disasters be heard, and those at a place more clearly from there', () => {
    for (const kind of DISASTERS) {
      const { rumble } = beds(during(kind));
      expect(rumble.loud, kind).toBeGreaterThan(0.04);
    }
    for (const kind of ['tornado', 'quake'] as const) {
      const away = beds(during(kind, { side: 3, distance: 3 }));
      expect(away.rumble.loud).toBeLessThan(beds(during(kind)).rumble.loud * 0.7);
      expect(away.rumble.side).toBeCloseTo(0.7);
    }
    expect(beds(during('blizzard')).wind.loud).toBeGreaterThan(beds({ wind: 3 }).wind.loud);
    expect(beds(during('flood')).water.loud).toBeGreaterThan(0.1);
  });

  it('are never too much', () => {
    for (const kind of [null, ...DISASTERS]) {
      for (const weather of WEATHERS) {
        for (let wind = 0; wind < WIND_STRENGTHS; wind++) {
          const all = beds({
            ...{ weather, wind, dark: 1, tick: SUMMER },
            ...{ water: cover(1), trees: cover(1), fire: cover(500) },
            ...(kind && during(kind)),
          });
          const loud = BED_NAMES.map((name) => all[name].loud);
          expect(loud.every((value) => value >= 0 && value <= 0.7)).toBe(true);
          expect(loud.reduce((sum, value) => sum + value)).toBeLessThan(1.8);
        }
      }
    }
  });
});

describe('the calls', () => {
  it('leave each species some rest, and are not all at once', () => {
    const calls = listen({ animals: everyone }, 600);
    expect(calls.length).toBeGreaterThan(80);
    expect(new Set(calls.map(({ voice }) => voice)).size).toBeGreaterThan(8);
    for (const [index, call] of calls.entries()) {
      const before = calls[index - 1];
      if (before) expect(call.at - before.at).toBeGreaterThan(1);
      const same = calls.slice(0, index).findLast(({ voice }) => voice === call.voice);
      if (same) expect(call.at - same.at).toBeGreaterThanOrEqual(REST);
      expect(call.loud).toBeGreaterThan(0);
      expect(call.loud).toBeLessThan(0.5);
      expect(Math.abs(call.rate - 1)).toBeLessThanOrEqual(0.06);
    }
  });

  it('only come from those who are there', () => {
    expect(listen({}, 300)).toEqual([]);
    const calls = listen({ animals: new Map([['duck', { side: 1, distance: 1 }]]) }, 300);
    expect(calls.length).toBeGreaterThan(5);
    expect(calls.every(({ voice, side }) => voice === 'duck' && side > 0.6 && side < 0.8)).toBe(
      true,
    );
    const near = listen({ animals: new Map([['duck', middle]]) }, 300);
    expect(near[0]?.loud).toBeGreaterThan(calls[0]?.loud ?? 1);
  });

  it('are others by night than by day', () => {
    const count = (dark: number, species: Species) =>
      listen({ animals: everyone, dark }, 900).filter(({ voice }) => voice === species).length;
    expect(count(0, 'songbird')).toBeGreaterThan(10);
    expect(count(1, 'songbird')).toBe(0);
    expect(count(1, 'owl')).toBeGreaterThan(10);
    expect(count(0, 'owl')).toBe(0);
    expect(count(1, 'wolf')).toBeGreaterThan(count(0, 'wolf'));
  });

  it('are fewer from high above, in the winter and in a disaster', () => {
    const count = (around: Partial<Surroundings>, species: Species = 'songbird') =>
      listen({ animals: new Map([[species, middle]]), ...around }, 1500).length;
    const usual = count({});
    expect(count({ near: 0 }, 'deer')).toBeLessThan(count({}, 'deer') * 0.7);
    expect(count({ tick: WINTER })).toBeLessThan(usual);
    expect(count(during('storm'))).toBeLessThan(usual * 0.85);
    // These can only be heard from close by.
    expect(listen({ animals: new Map([['rabbit', middle]]), near: 0 }, 300)).toEqual([]);
  });
});

describe('thunder', () => {
  const struck = (tick: number, distance = 0): Partial<Surroundings> => ({
    ...during('storm'),
    lightning: { tick, side: distance, distance },
  });

  it('comes after each lightning, later if it is far away', () => {
    const mixer = new Mixer(createRandom(1));
    const at = (now: number, around: Partial<Surroundings>) =>
      mixer.mix({ ...quiet, ...around }, now).calls;
    // This one was before anyone listened.
    expect(at(0, struck(50))).toEqual([]);
    const [near] = at(1, struck(60));
    expect(near?.voice).toBe('thunder');
    expect(near?.delay).toBeGreaterThanOrEqual(0.5);
    expect(at(1.25, struck(60))).toEqual([]);
    // Not one after the other, also when time goes fast.
    expect(at(2, struck(70))).toEqual([]);
    const [far] = at(20, struck(80, 2));
    expect(far?.delay).toBeGreaterThan(near?.delay ?? 9);
    expect(far?.loud).toBeLessThan(near?.loud ?? 0);
    // Another storm, and another world.
    expect(at(40, {})).toEqual([]);
    expect(at(60, struck(5))).toHaveLength(1);
    expect(mixer.mix(null, 70)).toMatchObject({ calls: [], beds: { wind: { loud: 0 } } });
    expect(at(80, struck(3))).toEqual([]);
  });
});
