import { describe, expect, it } from 'vitest';
import { emptyView, type AnimalView } from '../live/frame.ts';
import { SPECIES, type Activity, type Species } from '../sim/index.ts';
import { Gaits, hops, liftAt } from './gait.ts';
import { lookAt, newMotion, placeAnimal } from './motion.ts';

const WIDTH = 40;
/** An animal that goes to the right, cell by cell, with some ticks for each. */
function* wayOf(species: Species, activity: Activity, ticks: number, cells: number) {
  for (let cell = 0; cell < cells; cell++) {
    const since = 100 + cell * ticks;
    const step = { from: 50 + cell, at: 51 + cell, since, until: since + ticks };
    yield { ...emptyView(), id: 9, species, activity, ...step } satisfies AnimalView;
  }
}
const follow = (gaits: Gaits, animal: AnimalView, time: number, lively = true) => {
  const motion = placeAnimal(animal, time, WIDTH, newMotion());
  gaits.follow(animal, motion, time, lively);
  return motion;
};

describe('a step', () => {
  it.each(SPECIES)('of a %s goes on in the next cell', (species) => {
    for (const [activity, ticks] of [
      ['wander', 6],
      ['flee', 2],
    ] as const) {
      const gaits = new Gaits();
      let last: number | undefined;
      let height = 0;
      for (const animal of wayOf(species, activity, ticks, 12)) {
        for (let part = 0; part < 20; part++) {
          const time = animal.since + (part * ticks) / 20;
          const { phase } = follow(gaits, animal, time);
          const pace = activity === 'flee' ? 'run' : 'walk';
          const lift = liftAt(animal, pace, phase);
          if (last !== undefined) {
            // Never back or ahead by more than one of its pictures.
            expect((((phase - last) % 1) + 1) % 1).toBeLessThan(1 / 6);
            expect(Math.abs(lift - height)).toBeLessThan(2.1);
          }
          last = phase;
          height = lift;
        }
      }
    }
  });

  it('is longer for long legs, and for those who run', () => {
    const stepsOf = (species: Species, activity: Activity, adult = true) => {
      const gaits = new Gaits();
      const [animal] = [...wayOf(species, activity, 6, 1)];
      if (!animal) throw new Error('There is no way');
      return follow(gaits, { ...animal, adult }, animal.until).phase;
    };
    expect(stepsOf('deer', 'wander')).toBeLessThan(stepsOf('fox', 'wander'));
    expect(stepsOf('wolf', 'wander')).toBeLessThan(stepsOf('wolf', 'wander', false));
    expect(stepsOf('wolf', 'flee')).toBeLessThan(stepsOf('wolf', 'wander'));
    // A hop ends in the next cell, however long the way is.
    for (const species of SPECIES.filter(hops)) expect(stepsOf(species, 'wander')).toBe(1);
  });

  it('begins again after a break, and a runner that stops comes down softly', () => {
    const gaits = new Gaits();
    const way = [...wayOf('deer', 'flee', 3, 9)];
    // It stops at the moment when it is the highest.
    let stop = way[0] as AnimalView;
    let highest = 0;
    for (const animal of way) {
      const { phase } = follow(gaits, animal, animal.until);
      if (liftAt(animal, 'run', phase) <= highest) continue;
      highest = liftAt(animal, 'run', phase);
      stop = animal;
    }
    expect(highest).toBeGreaterThan(1);
    const again = new Gaits();
    for (const animal of way) {
      follow(again, animal, animal.until);
      if (animal === stop) break;
    }
    const { at, until } = stop;
    const rest = { ...stop, activity: 'idle', from: at, since: until, until: until + 9 } as const;
    const heights = [0, 0.5, 1, 1.5, 2, 5].map((late) => {
      const time = until + late;
      return lookAt(rest, follow(again, rest, time), time, true).lift;
    });
    expect(heights[0]).toBeCloseTo(highest);
    expect(heights).toEqual(heights.toSorted((a, b) => b - a));
    expect(heights.slice(4)).toEqual([0, 0]);
    expect(follow(again, rest, until, false).height).toBe(0);
    const next = { ...stop, from: at, at: at + 1, since: until + 9, until: until + 12 };
    expect(follow(again, next, next.since).phase).toBe(0);
  });

  it('is the same for the same moment, however often it is drawn', () => {
    const [often, seldom] = [new Gaits(), new Gaits()];
    for (const animal of wayOf('wolf', 'wander', 5, 6)) {
      for (let part = 0; part < 7; part++) follow(often, animal, animal.since + part / 2);
      const time = animal.since + 3.3;
      expect(follow(often, animal, time)).toEqual(follow(seldom, animal, time));
    }
  });
});

it('animals that are gone are forgotten, but only when there are many', () => {
  const gaits = new Gaits();
  const [animal] = [...wayOf('wolf', 'wander', 5, 1)];
  for (let id = 1; id <= 500; id++) {
    follow(gaits, { ...(animal as AnimalView), id, since: id, until: id + 5 }, id);
  }
  gaits.tidy(505);
  expect(gaits.size).toBeLessThan(70);
  gaits.tidy(5000);
  expect(gaits.size).toBeGreaterThan(50);
});
