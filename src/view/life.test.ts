import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { emptyView, type AnimalView } from '../live/frame.ts';
import { ACTIVITIES, SPECIES, TICKS_PER_DAY, Terrain } from '../sim/index.ts';
import { drawnAnimal } from './animals.ts';
import { isBeast } from './beasts.ts';
import { CELL } from './camera.ts';
import { drawButterflies, drawFalling, eachFirefly, type Fill } from './details.ts';
import type { Leaves } from './dress.ts';
import { CROWN, Wings, canFly, eachMember } from './flight.ts';
import { Gaits } from './gait.ts';
import { CHUNK, FOAM, Ground, WATER } from './ground.ts';
import { lookAt, newMotion, placeAnimal, sunAt } from './motion.ts';
import { FADED, Tracks } from './tracks.ts';

const WIDTH = 40;
const animalOf = (changes: Partial<AnimalView>): AnimalView => ({ ...emptyView(), ...changes });

describe('birds', () => {
  const hawk = animalOf({ id: 3, species: 'hawk', activity: 'wander' });

  it('go up and come down little by little', () => {
    const wings = new Wings();
    expect(wings.heightOf(hawk, false, 0, 100)).toBe(0);
    const up = [101, 103, 106, 130].map((time) => wings.heightOf(hawk, true, 0, time));
    expect(up).toEqual(up.toSorted((a, b) => a - b));
    expect(up[0]).toBeLessThan(15);
    expect(up[3]).toBeGreaterThan(25);
    expect(wings.lastOf(3)).toBe(up[3]);
    // It dives for its prey, and rests on a tree.
    expect(wings.heightOf({ ...hawk, activity: 'hunt' }, true, 0, 160)).toBeLessThan(12);
    expect(wings.heightOf(hawk, false, CROWN, 190)).toBe(CROWN);
    // After a jump in time, it is at once where it belongs.
    expect(wings.heightOf(hawk, false, 0, 20)).toBe(0);
  });

  it('are forgotten when they are gone, but only when there are many', () => {
    const wings = new Wings();
    for (let id = 1; id <= 500; id++) wings.heightOf({ ...hawk, id }, false, 9, id);
    wings.tidy(505);
    expect(wings.lastOf(10)).toBe(0);
    expect(wings.lastOf(499)).toBe(9);
    wings.tidy(5000);
    expect(wings.lastOf(499)).toBe(9);
  });

  it('are those who live in the air', () => {
    expect(SPECIES.filter(canFly)).toEqual(['songbird', 'hawk', 'owl']);
  });
});

describe('a flock', () => {
  const membersOf = (changes: Partial<AnimalView>, time = 0, lively = true, far = false) => {
    const places: { x: number; y: number }[] = [];
    eachMember(animalOf(changes), time, lively, far, ({ x, y }) => places.push({ x, y }));
    return places;
  };

  it('is drawn with several of them close together, and all others with one', () => {
    for (const species of SPECIES) {
      const [old, young] = [true, false].map((adult) => membersOf({ species, adult, id: 7 }));
      const flock = species === 'songbird' || species === 'fish';
      expect(old?.length, species).toBe(flock ? (species === 'fish' ? 4 : 5) : 1);
      expect(young?.length, species).toBe(flock ? 3 : 1);
      for (const { x, y } of old ?? []) expect(Math.hypot(x, y)).toBeLessThan(15);
    }
  });

  it('is only half as many from far away, and never nobody', () => {
    const flock = membersOf({ species: 'songbird' });
    const few = membersOf({ species: 'songbird' }, 0, true, true);
    expect(few).toEqual(flock.slice(0, Math.ceil(flock.length / 2)));
    expect(membersOf({ species: 'deer' }, 0, true, true)).toHaveLength(1);
  });

  it('only moves by itself if it is lively', () => {
    const fish = { species: 'fish', adult: true, id: 7 } as const;
    expect(membersOf(fish, 0, false)).toEqual(membersOf(fish, 50, false));
    expect(membersOf(fish, 0)).not.toEqual(membersOf(fish, 50));
  });
});

describe('the pictures of an animal', () => {
  const walking = { from: 100, at: 101, since: 0, until: 10 };
  const lookOf = (changes: Partial<AnimalView>, time: number, lively = true) => {
    const animal = animalOf(changes);
    const motion = placeAnimal(animal, time, WIDTH, newMotion());
    new Gaits().follow(animal, motion, time, lively);
    return lookAt(animal, motion, time, lively);
  };
  const picturesOf = (changes: Partial<AnimalView>, until: number, lively = true) =>
    new Set(
      Array.from({ length: until * 2 }, (_, half) => {
        const { pose, picture } = lookOf(changes, half / 2, lively);
        return `${pose} ${String(picture)}`;
      }),
    );

  it('exist for whatever it does, and it never sinks into the ground', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...SPECIES),
        fc.constantFrom(...ACTIVITIES),
        fc.record({ adult: fc.boolean(), id: fc.integer({ min: 1, max: 5000 }) }),
        fc.double({ min: 0, max: 5000, noNaN: true }),
        fc.boolean(),
        (species, activity, rest, time, lively) => {
          for (const way of [walking, { from: 5, at: 5 }]) {
            const { pose, picture, lift } = lookOf(
              { species, activity, ...rest, ...way },
              time,
              lively,
            );
            const { adult, young } = drawnAnimal(species);
            expect((rest.adult ? adult : young)[pose][picture]).toBeDefined();
            expect(lift).toBeGreaterThanOrEqual(0);
            const leaps = species === 'fox' || species === 'wolf';
            expect(lift).toBeLessThanOrEqual(activity === 'blown' ? 11 : leaps ? 9 : 6);
          }
        },
      ),
    );
  });

  it('are four or six for each step, and others for a run, in which it leaves the ground', () => {
    for (const species of SPECIES) {
      const far = { from: 100, at: 140, since: 0, until: 30 };
      // Hawks and owls mostly glide.
      const glides = species === 'hawk' || species === 'owl';
      const count = isBeast(species) ? 6 : glides ? 2 : 4;
      const walk = picturesOf({ species, activity: 'wander', ...far }, 30);
      expect([...walk].filter((name) => name.startsWith('walk')).length).toBeGreaterThanOrEqual(
        count,
      );
      const lifts = Array.from({ length: 60 }, (_, half) => {
        return lookOf({ species, activity: 'flee', ...walking }, half / 6);
      });
      expect(new Set(lifts.map(({ pose }) => pose))).toContain('run');
      expect(Math.max(...lifts.map(({ lift }) => lift))).toBeGreaterThan(1);
    }
  });

  it('show hunters that sneak, rush, and leap onto their prey in the end', () => {
    for (const species of ['fox', 'wolf'] as const) {
      const at = (changes: Partial<AnimalView>, time: number) =>
        lookOf({ species, ...walking, ...changes }, time);
      expect(at({ activity: 'hunt', until: 5 }, 2).pose).toBe('walk');
      expect(at({ activity: 'hunt', until: 3 }, 2).pose).toBe('run');
      // The meal takes longer than the leap.
      const leap = [0, 2, 3.9, 4, 20].map((time) => at({ activity: 'eat', until: 25 }, time));
      expect(leap.map(({ pose }) => pose)).toEqual(['leap', 'leap', 'leap', 'eat', 'eat']);
      expect(new Set(leap.slice(0, 3).map(({ picture }) => picture)).size).toBe(3);
      expect(leap[1]?.lift).toBeGreaterThan(5);
      expect(leap[0]?.lift).toBe(0);
      expect(leap[2]?.lift).toBeLessThan(1);
      // Nobody jumps for those who prefer less motion.
      expect(lookOf({ species, ...walking, activity: 'eat', until: 25 }, 2, false).lift).toBe(0);
    }
    expect(lookOf({ species: 'bear', ...walking, activity: 'eat', until: 25 }, 2).pose).toBe('run');
  });

  it('show a fox that jumps onto a mouse now and then', () => {
    const mouse = { species: 'fox', activity: 'mouse', from: 5, at: 5, id: 5 } as const;
    const bites = Array.from({ length: 10 }, (_, bite) =>
      lookOf({ ...mouse, since: bite * 4, until: bite * 4 + 4 }, bite * 4 + 2),
    );
    expect(bites.filter(({ pose }) => pose === 'leap')).toHaveLength(2);
    expect(Math.max(...bites.map(({ lift }) => lift))).toBe(9);
  });

  it('show how it breathes, chews, drinks, picks berries and looks around', () => {
    const doing = (activity: AnimalView['activity']) => picturesOf({ activity, id: 3 }, 600);
    expect(doing('rest')).toEqual(new Set(['sleep 0', 'sleep 1']));
    expect(doing('graze')).toEqual(new Set(['eat 0', 'eat 1']));
    expect(doing('drink')).toEqual(new Set(['eat 0', 'eat 1']));
    expect(doing('pick')).toEqual(new Set(['eat 1', 'stand 0']));
    expect(doing('idle')).toEqual(new Set(['stand 0', 'stand 1', 'rare 0']));
  });

  it('do not change without a reason for those who prefer less motion', () => {
    for (const activity of ACTIVITIES) {
      expect(picturesOf({ activity, id: 3 }, 300, false).size).toBe(1);
      expect(lookOf({ activity, ...walking }, 5, false).lift).toBe(0);
    }
  });
});

describe('the sun', () => {
  it('moves shadows from one side to the other, slowly, once a day', () => {
    const lean = (time: number) => sunAt(time, 1, false).lean;
    // From dawn to dusk.
    for (let time = -119; time < 840; time++) {
      const step = lean(time + TICKS_PER_DAY) - lean(time - 1 + TICKS_PER_DAY);
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(0.01);
    }
    expect(lean(1081)).toBeLessThan(-1);
    expect(lean(839)).toBeGreaterThan(1);
    expect(lean(360)).toBeCloseTo(0);
  });

  it('stays where it is if someone wants that, and shines less through clouds', () => {
    const still = [0, 300, 800, 1000].map((time) => sunAt(time, 1, true).lean);
    expect(new Set(still).size).toBe(1);
    expect(sunAt(300, 0.4, false).strength).toBe(0.4);
  });
});

describe('footprints', () => {
  const soft = (at: number) => at !== 0;
  const printsAt = (tracks: Tracks, time: number) => {
    const prints: { at: number; x: number; large: boolean; old: boolean }[] = [];
    tracks.each(time, (at, x, _y, large, old) => prints.push({ at, x, large, old }));
    return prints;
  };
  const run = (tracks: Tracks, animal: AnimalView, ticks: readonly number[]) => {
    for (const tick of ticks) {
      if (!tracks.startTick(tick)) continue;
      tracks.add(animal, tick, soft);
      tracks.endTick(tick);
    }
  };
  const step = animalOf({ species: 'deer', id: 4, from: 45, at: 46, since: 10, until: 20 });

  it('appear one after the other on the way, get old and go', () => {
    const tracks = new Tracks(WIDTH);
    run(tracks, step, [9, 10, 11, 12]);
    const counts = [11, 13, 18, 19].map((time) => printsAt(tracks, time).length);
    expect(counts).toEqual([0, 1, 2, 2]);
    const [first, second] = printsAt(tracks, 19);
    expect(second?.x).toBeGreaterThan(first?.x ?? 0);
    expect(first).toMatchObject({ large: true, old: false });
    expect(printsAt(tracks, 10 + FADED - 1)[0]?.old).toBe(true);
    expect(printsAt(tracks, 11 + FADED)).toEqual([]);
  });

  it('are small for a young one, and are only left where the ground is soft', () => {
    const tracks = new Tracks(WIDTH);
    run(tracks, { ...step, adult: false }, [10]);
    expect(printsAt(tracks, 20)[0]?.large).toBe(false);
    const hard = new Tracks(WIDTH);
    hard.startTick(10);
    hard.add(step, 10, () => false);
    hard.add({ ...step, from: 46 }, 10, soft);
    expect(printsAt(hard, 20)).toEqual([]);
  });

  it('are forgotten when time goes back, and there are never too many', () => {
    const tracks = new Tracks(WIDTH);
    for (let tick = 1; tick < 2000; tick++) {
      run(tracks, { ...step, at: 45 + WIDTH, since: tick, until: tick + 1 }, [tick]);
    }
    expect(printsAt(tracks, 1999).length).toBeLessThanOrEqual(1400);
    expect(tracks.startTick(1999)).toBe(false);
    expect(tracks.startTick(50)).toBe(true);
    expect(printsAt(tracks, 1999)).toEqual([]);
  });
});

describe('small life', () => {
  const bounds = { x0: 0, x1: WIDTH, y0: 0, y1: 30 };
  const collect = (draw: (fill: Fill) => void) => {
    const boxes: { color: string; x: number; y: number }[] = [];
    draw((color, x, y) => boxes.push({ color, x, y }));
    return boxes;
  };
  const everywhere = () => true;

  it('stays near its home, and moves without jumps', () => {
    const drawFireflies: typeof drawButterflies = (bounds, width, beat, isHome, fill) => {
      eachFirefly(bounds, width, beat, isHome, (x, y) => {
        fill('#fff3a0', x, y, 1, 1);
      });
    };
    for (const draw of [drawButterflies, drawFireflies]) {
      const at = (beat: number) =>
        collect((fill) => {
          draw(bounds, WIDTH, beat, everywhere, fill);
        }).filter(({ color }) => color === '#3a3030' || color === '#fff3a0');
      const [now, later] = [at(10), at(10.02)];
      expect(now.length).toBeGreaterThan(5);
      now.forEach(({ x, y }, index) => {
        const next = later[index] ?? { x: 0, y: 0 };
        expect(Math.hypot(next.x - x, next.y - y)).toBeLessThan(2);
        expect(x).toBeGreaterThan(-3 * CELL);
        expect(x).toBeLessThan((WIDTH + 3) * CELL);
      });
      const nowhere = collect((fill) => {
        draw(bounds, WIDTH, 10, () => false, fill);
      });
      expect(nowhere).toEqual([]);
    }
  });

  it('falls from trees in autumn and flies from them in spring, with the wind', () => {
    const falling = (leaves: Leaves | undefined, seeds: boolean, side = 0) =>
      collect((fill) => {
        drawFalling(bounds, WIDTH, 7, side, seeds, () => leaves, fill);
      });
    expect(falling('golden', false).length).toBeGreaterThan(20);
    expect(falling('golden', false).length).toBeLessThanOrEqual(160);
    expect(falling('red', false)[0]?.color).not.toBe(falling('golden', false)[0]?.color);
    expect(falling('green', true).length).toBeGreaterThan(20);
    for (const none of [falling('green', false), falling('bare', true), falling(undefined, true)]) {
      expect(none).toEqual([]);
    }
    const middle = (boxes: { x: number }[]) =>
      boxes.reduce((sum, { x }) => sum + x, 0) / boxes.length;
    expect(middle(falling('red', false, 3))).toBeGreaterThan(middle(falling('red', false)) + 5);
  });
});

describe('the shore', () => {
  it('has three rows of foam all around the land, and water that gets deeper further out', () => {
    const map = { width: CHUNK, height: CHUNK };
    const terrain = new Uint8Array(CHUNK * CHUNK).fill(Terrain.water);
    terrain[5 * CHUNK + 5] = Terrain.rock;
    const side = CHUNK * CELL;
    let inks = new Uint8Array();
    const nothing = new Uint8Array(terrain.length);
    new Ground(map, terrain, nothing, nothing).paint(
      { x0: 0, x1: CHUNK, y0: 0, y1: CHUNK },
      (_x, _y, _width, _height, piece) => {
        inks = piece.slice();
      },
    );
    const at = (x: number, y: number) => inks[y * side + x];
    const [from, to, middle] = [5 * CELL, 6 * CELL - 1, 5 * CELL + 1];
    for (let away = 1; away <= 3; away++) {
      const ink = FOAM + away - 1;
      expect([at(from - away, middle), at(to + away, middle)]).toEqual([ink, ink]);
      expect(at(middle, from - away)).toBe(ink);
    }
    expect([at(from - 4, middle), at(to + 4, middle)]).toEqual([WATER, WATER]);
    // Each tone comes after the one before it. Where two of them meet, they are mixed in dots.
    const tones = Array.from({ length: from - 3 }, (_, away) => at(from - 4 - away, middle) ?? 0);
    expect(new Set(tones)).toEqual(new Set([WATER, WATER + 1, WATER + 2, WATER + 3]));
    tones.forEach((tone, index) => {
      for (const later of tones.slice(index + 1)) expect(later).toBeGreaterThanOrEqual(tone - 1);
    });
    // Around the corner, where another cell begins.
    expect(at(from - 1, from - 1)).toBe(FOAM + 1);
  });
});
