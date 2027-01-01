import type { Species } from '../sim/index.ts';
import { shiftPart, type Drawing, type Palette } from './art.ts';
import { putMarks, resize } from './coats.ts';
import { BEASTS, BEAST_STEPS, isBeast, type Beast } from './beasts.ts';
import { DRAWN } from './creatures.ts';
import { eating, leaping, runAt, sleeping, standing, walkAt, type Picture } from './rig.ts';

/**
 * What an animal can be seen doing. Animals look to the right, and stand on the lowest row. `rare` is
 * what a species does now and then when it has nothing else to do, and `leap` the jump of a hunter onto its
 * prey.
 */
export const POSES = ['stand', 'walk', 'run', 'eat', 'sleep', 'rare', 'leap'] as const;
export type Pose = (typeof POSES)[number];
export type Poses = Record<Pose, readonly Picture[]>;

type Small = keyof typeof DRAWN;
/** Where the head is while it eats: left, top, right and bottom. */
const HEADS: Record<Small, Record<'adult' | 'young', readonly [number, number, number, number]>> = {
  rabbit: { adult: [5, 0, 8, 3], young: [4, 0, 5, 2] },
  squirrel: { adult: [5, 2, 7, 4], young: [4, 1, 4, 3] },
  songbird: { adult: [4, 1, 5, 2], young: [4, 1, 4, 2] },
  hawk: { adult: [8, 2, 11, 5], young: [4, 1, 7, 3] },
  owl: { adult: [7, 1, 11, 5], young: [4, 1, 6, 3] },
  fish: { adult: [6, 1, 6, 2], young: [4, 0, 4, 1] },
  duck: { adult: [7, 2, 9, 4], young: [4, 1, 5, 2] },
  frog: { adult: [4, 0, 5, 1], young: [4, 0, 4, 1] },
};

/** Closes the eyes: they are the first dark pixels from above. */
function blink(drawing: Drawing): Drawing {
  const eyes = drawing.findIndex((row) => row.includes('k'));
  return drawing.map((row, y) =>
    y === eyes ? row.replace(/(.)k/g, (_, beside: string) => beside + beside) : row,
  );
}

/** Where the head begins while it sleeps. */
const SLEEPING_HEADS: Record<Small, Record<'adult' | 'young', number>> = {
  rabbit: { adult: 6, young: 4 },
  squirrel: { adult: 6, young: 4 },
  songbird: { adult: 4, young: 4 },
  hawk: { adult: 6, young: 4 },
  owl: { adult: 9, young: 7 },
  fish: { adult: 5, young: 4 },
  duck: { adult: 6, young: 4 },
  frog: { adult: 5, young: 4 },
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
  return isBeast(species) ? moveBeast(species, age) : collectDrawn(species, age);
}

function collectDrawn(species: Small, age: 'adult' | 'young'): Poses {
  const { stand, walk, stride, eat, sleep, pass, rare } = DRAWN[species][age];
  const [box, asleep] = [HEADS[species][age], SLEEPING_HEADS[species][age]];
  const on = (head: number, ...drawings: Drawing[]): Picture[] =>
    drawings.map((drawing) => ({ drawing, head }));
  const awake = (...drawings: Drawing[]) => on(box[0] - 1, ...drawings);
  return {
    stand: awake(stand, blink(stand)),
    // From the ground, up, through the air, and down again.
    walk: awake(walk, stride, pass, walk),
    run: awake(walk, stride, pass, stride),
    eat: awake(eat, shiftPart(eat, box, -1)),
    // The smallest ones, and fish, are too flat for a breath.
    sleep: on(asleep, sleep, sleep.length > 3 ? breathe(sleep, asleep) : sleep),
    // Who sits up has its head above its back.
    rare: rare
      ? awake(rare, blink(rare)).map((picture) => ({ ...picture, top: rare.length / 2 }))
      : awake(stand),
    leap: awake(pass),
  };
}

const STEPS = Array.from({ length: BEAST_STEPS }, (_, index) => index / BEAST_STEPS);
function moveBeast(species: Beast, age: 'adult' | 'young'): Poses {
  const { [age]: rig, rare } = BEASTS[species];
  const leaps = species === 'fox' || species === 'wolf';
  const stand = standing(rig);
  const close = (picture: Picture): Picture => ({ ...picture, drawing: blink(picture.drawing) });
  const show = age === 'adult' ? rare?.(rig) : undefined;
  return {
    stand: [stand, close(stand)],
    walk: STEPS.map((phase) => walkAt(rig, phase)),
    run: STEPS.map((phase) => runAt(rig, phase)),
    eat: [eating(rig, 0), eating(rig, 1)],
    sleep: [sleeping(rig, 0), sleeping(rig, 1)],
    rare: show ? [show, close(show)] : [stand],
    leap: age === 'adult' && leaps ? ([0, 1, 2] as const).map((at) => leaping(rig, at)) : [stand],
  };
}

interface Animal {
  palette: Palette;
  adult: Poses;
  young: Poses;
}
const known = new Map<Species, Animal>();
/** All pictures of a species. They are only made when they are needed for the first time. */
export function drawnAnimal(species: Species): Animal {
  const animal = known.get(species) ?? {
    palette: (isBeast(species) ? BEASTS[species] : DRAWN[species]).palette,
    adult: posesOf(species, 'adult'),
    young: posesOf(species, 'young'),
  };
  known.set(species, animal);
  return animal;
}

/** The pictures of a species with the marks and the build that its genes give it. */
export function dressPoses(
  species: Species,
  adult: boolean,
  pattern: number,
  build: number,
): Record<Pose, Drawing[]> {
  const poses = drawnAnimal(species)[adult ? 'adult' : 'young'];
  return Object.fromEntries(
    POSES.map((pose) => [
      pose,
      poses[pose].map(({ drawing, head, top }) => {
        const marked = putMarks(species, drawing, pattern, head, top);
        // Owls look at us: no build may cost them an eye.
        return adult ? resize(marked, build, species === 'owl' ? 0.15 : undefined) : marked;
      }),
    ]),
  ) as Record<Pose, Drawing[]>;
}
