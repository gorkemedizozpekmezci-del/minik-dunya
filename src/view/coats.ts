import { GENES, type Genes, type Species } from '../sim/index.ts';
import type { Drawing, Palette } from './art.ts';

/**
 * How genes look. The shade changes the colors of the fur, the pattern adds marks to it, and the build
 * makes an adult a bit smaller or larger. Eyes, noses and white parts stay as they are.
 */
export const USUAL: Genes = { shade: 2, pattern: 0, build: 1 };

interface Fur {
  /** The letters of the fur, the main one first. */
  letters: string;
  /** What light and dark ones of the species tend to. */
  light: string;
  dark: string;
}

const FURS: Record<Species, Fur> = {
  rabbit: { letters: 'bld', light: '#e6d3b1', dark: '#453d3a' },
  squirrel: { letters: 'rle', light: '#eba058', dark: '#3b2621' },
  deer: { letters: 'tlu', light: '#e7b57c', dark: '#5a3620' },
  boar: { letters: 'bld', light: '#a98a6b', dark: '#211b1a' },
  fox: { letters: 'ole', light: '#f6b46a', dark: '#7d2811' },
  wolf: { letters: 'gle', light: '#dcdedf', dark: '#262a31' },
  bear: { letters: 'bld', light: '#c39a68', dark: '#22160f' },
  songbird: { letters: 'bld', light: '#a9d3ee', dark: '#1f3550' },
  hawk: { letters: 'bld', light: '#cfa67c', dark: '#2b1a12' },
  owl: { letters: 'bld', light: '#ddcbb0', dark: '#33271c' },
  fish: { letters: 'bld', light: '#e39a5a', dark: '#0f1f2c' },
  duck: { letters: 'bldc', light: '#dcc6a0', dark: '#3a281a' },
  frog: { letters: 'bld', light: '#b5d86a', dark: '#1d3516' },
};

/** For each shade, how far the colors go to the light or to the dark ones. */
const STEPS = [-0.45, -0.22, 0, 0.24, 0.48] as const;
/** The letters of light and of dark marks. */
const [SPOT, SADDLE] = ['S', 'D'] as const;
const MARKS = { [SPOT]: -0.55, [SADDLE]: 0.55 } as const;

const channels = (color: string) =>
  [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));

/** A color on the way from one to another, `share` from 0 to 1. */
export function mix(from: string, to: string, share: number): string {
  const goal = channels(to);
  const mixed = channels(from).map((value, index) =>
    Math.round(value + ((goal[index] ?? 0) - value) * share),
  );
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

/** The colors of an animal with a shade, and those of its marks. */
export function furColors(species: Species, palette: Palette, shade: number): Palette {
  const { letters, light, dark } = FURS[species];
  const tone = (color: string, step: number) => mix(color, step < 0 ? light : dark, Math.abs(step));
  const colors = { ...palette };
  for (const letter of letters) colors[letter] = tone(palette[letter] ?? '', STEPS[shade] ?? 0);
  const main = colors[letters.charAt(0)] ?? '';
  for (const [letter, step] of Object.entries(MARKS)) colors[letter] = tone(main, step);
  return colors;
}

/**
 * Puts the marks of a pattern onto the back: light spots with 1, a dark saddle with 2. They follow the
 * back in every pose, up to the column where the head begins.
 */
export function putMarks(
  species: Species,
  drawing: Drawing,
  pattern: number,
  head: number,
  top = 0,
): Drawing {
  if (pattern === 0) return drawing;
  const { letters } = FURS[species];
  /** How much fur there is above a pixel, by its column. */
  const depths: number[] = [];
  return drawing.map((row, y) =>
    Array.from(row, (letter, x) => {
      if (y < top || x >= head || !letters.includes(letter)) return letter;
      const depth = (depths[x] = (depths[x] ?? -1) + 1);
      if (pattern === 2) return depth < 2 && x > 1 ? SADDLE : letter;
      return (depth === 1 && x % 3 === 1) || (depth === 3 && x % 3 === 2) ? SPOT : letter;
    }).join(''),
  );
}

/**
 * Leaves out a row and a column for a small build, and doubles them for a large one. `side` is where
 * the column is, from 0 to 1.
 */
export function resize(drawing: Drawing, build: number, side = 0.35): Drawing {
  if (build === USUAL.build) return drawing;
  const times = build < USUAL.build ? 0 : 2;
  const change = <T>(list: readonly T[], at: number) =>
    list.flatMap((item, index) => (index === at ? Array<T>(times).fill(item) : [item]));
  const column = Math.floor((drawing[0]?.length ?? 0) * side);
  return change(drawing, drawing.length - 3).map((row) => change(Array.from(row), column).join(''));
}

/** Goes through all looks that genes can give. */
export function eachCoat(visit: (coat: Genes, index: number) => void): void {
  let index = 0;
  for (let shade = 0; shade < GENES.shade; shade++) {
    for (let pattern = 0; pattern < GENES.pattern; pattern++) {
      for (let build = 0; build < GENES.build; build++) visit({ shade, pattern, build }, index++);
    }
  }
}
/** The place of a coat in that order. */
export const coatIndex = ({ shade, pattern, build }: Readonly<Genes>): number =>
  (shade * GENES.pattern + pattern) * GENES.build + build;
