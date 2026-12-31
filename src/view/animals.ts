import { forSpecies, type Species } from '../sim/index.ts';
import { shiftPart, swapLetters, type Drawing, type Palette } from './art.ts';
import { putMarks, resize } from './coats.ts';
import { DRAWN } from './creatures.ts';

/**
 * What an animal can be seen doing. Animals look to the right, and stand on the lowest row. `rare` is
 * what a species does now and then when it has nothing else to do.
 */
export const POSES = ['stand', 'walk', 'run', 'eat', 'sleep', 'rare'] as const;
export type Pose = (typeof POSES)[number];
export type Poses = Record<Pose, readonly Drawing[]>;

/** Near and far legs. They change places after half of the steps. */
const LEGS: Record<Species, readonly [string, string]> = {
  rabbit: ['b', 'd'],
  squirrel: ['r', 'e'],
  deer: ['t', 'u'],
  boar: ['b', 'd'],
  fox: ['d', 'f'],
  wolf: ['g', 'e'],
  bear: ['b', 'd'],
  songbird: ['b', 'd'],
  hawk: ['b', 'd'],
  owl: ['b', 'd'],
  fish: ['b', 'd'],
  duck: ['b', 'd'],
  frog: ['b', 'd'],
};
/** Where the head is while it eats: left, top, right and bottom. */
const HEADS: Record<
  Species,
  Record<'adult' | 'young', readonly [number, number, number, number]>
> = {
  rabbit: { adult: [8, 0, 11, 4], young: [4, 0, 6, 2] },
  squirrel: { adult: [7, 3, 11, 7], young: [4, 2, 6, 4] },
  deer: { adult: [13, 3, 17, 9], young: [7, 2, 10, 5] },
  boar: { adult: [13, 4, 17, 9], young: [7, 1, 9, 5] },
  fox: { adult: [11, 2, 15, 7], young: [6, 1, 9, 4] },
  wolf: { adult: [13, 3, 18, 8], young: [6, 1, 10, 5] },
  bear: { adult: [18, 5, 23, 9], young: [9, 2, 12, 5] },
  songbird: { adult: [6, 1, 7, 2], young: [4, 1, 5, 2] },
  hawk: { adult: [6, 2, 10, 4], young: [4, 1, 7, 3] },
  owl: { adult: [7, 1, 11, 5], young: [4, 1, 6, 3] },
  fish: { adult: [6, 1, 7, 2], young: [4, 1, 4, 2] },
  duck: { adult: [7, 3, 11, 6], young: [4, 1, 6, 3] },
  frog: { adult: [5, 1, 7, 2], young: [4, 1, 4, 2] },
};

const withLegs = (body: Drawing, legs: Drawing): Drawing => [
  ...body.slice(0, body.length - legs.length),
  ...legs,
];

/** Closes the eyes: they are the first dark pixels from above. */
function blink(drawing: Drawing): Drawing {
  const eyes = drawing.findIndex((row) => row.includes('k'));
  return drawing.map((row, y) =>
    y === eyes ? row.replace(/(.)k/g, (_, beside: string) => beside + beside) : row,
  );
}

/** Where the head begins while it sleeps. */
const SLEEPING_HEADS: Record<Species, Record<'adult' | 'young', number>> = {
  rabbit: { adult: 8, young: 4 },
  squirrel: { adult: 8, young: 5 },
  deer: { adult: 9, young: 6 },
  boar: { adult: 12, young: 6 },
  fox: { adult: 10, young: 6 },
  wolf: { adult: 13, young: 7 },
  bear: { adult: 17, young: 8 },
  songbird: { adult: 6, young: 4 },
  hawk: { adult: 6, young: 4 },
  owl: { adult: 9, young: 6 },
  fish: { adult: 6, young: 4 },
  duck: { adult: 7, young: 5 },
  frog: { adult: 6, young: 5 },
};
/** A deep breath: the back rises by a pixel, but not the head. */
function breathe(drawing: Drawing, head: number): Drawing {
  const rows = ['.'.repeat(drawing[0]?.length ?? 0), ...drawing];
  return rows.map((row, y) => {
    const below = rows[y + 1];
    // The lowest rows lie on the ground.
    return below === undefined || y > rows.length - 3
      ? row
      : below.slice(0, head) + row.slice(head);
  });
}

function posesOf(species: Species, age: 'adult' | 'young'): Poses {
  const { stand, walk, stride, eat, sleep, pass, gather, legs, rare } = DRAWN[species][age];
  const pair = LEGS[species];
  const eating = [eat, shiftPart(eat, HEADS[species][age], -1)];
  const common = {
    stand: [stand, blink(stand)],
    eat: eating,
    sleep: [sleep, breathe(sleep, SLEEPING_HEADS[species][age])],
    rare: rare ? [rare, blink(rare)] : [stand],
  };
  // From the ground, up, through the air, and down again.
  if (!gather)
    return { ...common, walk: [walk, stride, pass, walk], run: [walk, stride, pass, stride] };
  const first = legs ? withLegs(stand, legs) : walk;
  const middle = withLegs(stand, pass);
  const below = withLegs(stand, gather);
  const swap = (drawing: Drawing, count: number) =>
    swapLetters(drawing, drawing.length - count, pair);
  // The body has the same colors as the legs, so only rows with nothing but legs are changed.
  const feet = pass.length - 1;
  return {
    ...common,
    walk: [first, middle, swap(first, feet), swap(middle, feet)],
    run: [stride, below, swap(stride, feet - 1), swap(below, feet)],
  };
}

export const ANIMALS: Record<Species, { palette: Palette; adult: Poses; young: Poses }> =
  forSpecies((species) => ({
    palette: DRAWN[species].palette,
    adult: posesOf(species, 'adult'),
    young: posesOf(species, 'young'),
  }));

/** The pictures of a species with the marks and the build that its genes give it. */
export function dressPoses(
  species: Species,
  adult: boolean,
  pattern: number,
  build: number,
): Poses {
  const age = adult ? 'adult' : 'young';
  const poses = ANIMALS[species][age];
  const [head] = HEADS[species][age];
  return Object.fromEntries(
    POSES.map((pose) => [
      pose,
      poses[pose].map((drawing) => {
        const begins = pose === 'sleep' ? SLEEPING_HEADS[species][age] : head - 1;
        // Who sits up has its head above its back.
        const top = pose === 'rare' && drawing !== poses.stand[0] ? drawing.length / 2 : 0;
        const marked = putMarks(species, drawing, pattern, begins, top);
        // Owls look at us: no build may cost them an eye.
        return adult ? resize(marked, build, species === 'owl' ? 0.15 : undefined) : marked;
      }),
    ]),
  ) as Record<Pose, Drawing[]>;
}
