import type { Species } from '../sim/index.ts';
import type { Palette } from './art.ts';
import { howling, sitting, upright, type Head, type Picture, type Rig } from './rig.ts';

/** The large animals: how they are built, and their heads. See `rig.ts`. */

const DEER: Palette = {
  t: '#b57a45',
  l: '#cf9a62',
  u: '#8f6033',
  a: '#6d4b2c',
  k: '#2b211b',
  w: '#f3e3c8',
  n: '#3a2a20',
};
const BOAR: Palette = {
  b: '#6b5444',
  l: '#8f7560',
  d: '#46352b',
  k: '#1f1916',
  n: '#c08d80',
  w: '#f7efe2',
  s: '#dcc096',
};
const FOX: Palette = {
  o: '#d9692b',
  l: '#ea8745',
  e: '#ab4b1c',
  k: '#2b1a14',
  w: '#fbeedd',
  d: '#5a3626',
  f: '#38201a',
};
const WOLF: Palette = {
  g: '#868d96',
  l: '#a5acb3',
  e: '#5b626c',
  k: '#1f2226',
  w: '#e9ebec',
  d: '#3c4149',
};
const BEAR: Palette = {
  b: '#7a5233',
  l: '#99704a',
  d: '#54371f',
  k: '#221710',
  m: '#c9a478',
};

const WOLF_HEAD: Head = {
  drawing: [
    '..e.g....',
    '..egge...',
    '.gggggg..',
    'ggggkggg.',
    'lgggggggk',
    'wlgggwww.',
    '.wwwww...',
  ],
  joint: [2, 4],
};
const WOLF_CUB: Head = {
  drawing: ['.e.g..', '.ggg..', 'ggkgg.', 'ggggwk', '.www..'],
  joint: [1, 3],
};
const FOX_HEAD: Head = {
  drawing: ['.e.o...', '.eoo...', 'looko..', 'loooowk', '.wwww..'],
  joint: [1, 3],
};
const FOX_CUB: Head = { drawing: ['.e.o.', 'ooko.', 'ooowk', '.ww..'], joint: [1, 2] };
const DEER_HEAD: Head = {
  drawing: [
    'a..a...a.',
    'a.aa..aa.',
    'aaa..aa..',
    '.aa..a...',
    '..aa.a...',
    '.uutttt..',
    '..utkttt.',
    '..ltttttn',
    '..tttww..',
  ],
  joint: [3, 7],
};
const DEER_DOWN: Head = {
  drawing: [
    '.tttu.....',
    '.ttttu.a..',
    '.ltktaaa.a',
    '..ttt..aaa',
    '..ttt...a.',
    '...tw.....',
    '...nn.....',
  ],
  joint: [2, 1],
};
const FAWN: Head = { drawing: ['.u.t..', '.uttt.', '.ttktt', '.ttttn', '.tww..'], joint: [2, 3] };
const BOAR_HEAD: Head = {
  drawing: [
    '.dd......',
    'bddbb....',
    'bbbbbb...',
    'bbbbkbb..',
    'bbbbbbbbn',
    'bbbbbwbbn',
    '.bbbbwb..',
    '..bbb....',
  ],
  joint: [2, 4],
};
const PIGLET: Head = { drawing: ['.dd...', 'bbbb..', 'bbkbb.', 'bbbbbn', '.bbb..'], joint: [1, 2] };
const BEAR_HEAD: Head = {
  drawing: [
    '.dd..bb....',
    '.ddbbbbb...',
    '.bbbbbbbb..',
    'bbbbbbkbb..',
    'bbbbbbbbmmk',
    'bbbbbbbmmmm',
    'bbbbbbbmmm.',
    '.bbbbbbmm..',
    '..bbbbb....',
  ],
  joint: [3, 4],
};
const BEAR_CUB: Head = {
  drawing: ['.d.bb..', '.bbbbb.', 'bbbkbb.', 'bbbbmmk', '.bbbmm.'],
  joint: [2, 3],
};

const WOLF_RIG: Rig = {
  width: 24,
  height: 17,
  tones: ['l', 'g', 'e'],
  belly: 'w',
  hips: [6.8, 7.6, 2.5],
  waist: [10.5, 7.6, 2.2],
  chest: [14.6, 7.9, 3.2],
  neck: [2.6, 2.2],
  nape: [17, 4.6],
  head: WOLF_HEAD,
  tail: [
    [-1.5, -0.6, 0.9],
    [-3.8, 1.4, 1.5],
    [-4.8, 4.2, 1.1],
  ],
  tailTones: ['g', 'g', 'e'],
  tip: 'd',
  legs: [1.8, 1.4, 0.7],
  feet: ['w', 'd', 1],
  apart: 2.4,
  reach: [4.2, 5.6],
  bowed: { nape: [18, 11.6] },
  resting: { nape: [17.6, 5.4], height: 8 },
  raised: {
    head: {
      drawing: ['......gk', '.....ggw', 'e...gggw', 'ee.gkgww', '.gggggw.', '.ggggww.', '.gggww..'],
      joint: [2, 5],
    },
    nape: [16, 4.4],
  },
};
const WOLF_CUB_RIG: Rig = {
  ...WOLF_RIG,
  width: 14,
  height: 10,
  hips: [4.4, 5, 1.7],
  waist: [6.4, 5, 1.6],
  chest: [8.2, 5, 1.9],
  neck: [1.5, 1.4],
  nape: [9.4, 3.2],
  head: WOLF_CUB,
  tail: [
    [-1, -0.4, 0.7],
    [-2.6, 0.4, 0.8],
    [-3.4, 1.6, 0.6],
  ],
  legs: [1.1, 0.9, 0.55],
  apart: 1.6,
  reach: [2.2, 3.2],
  bowed: { nape: [10, 6.6] },
  resting: { nape: [9.6, 3.4], height: 5 },
};

const FOX_RIG: Rig = {
  width: 17,
  height: 11,
  tones: ['l', 'o', 'e'],
  belly: 'w',
  hips: [6.2, 5.2, 1.7],
  waist: [8, 5.2, 1.5],
  chest: [10, 5.3, 1.9],
  neck: [1.5, 1.3],
  nape: [11.3, 3.5],
  head: FOX_HEAD,
  tail: [
    [-1, -0.3, 0.7],
    [-3, 0.6, 1.3],
    [-5, 1.6, 0.8],
  ],
  tailTones: ['l', 'o', 'e'],
  tip: 'w',
  legs: [1.2, 0.9, 0.55],
  feet: ['d', 'f', 3],
  apart: 1.6,
  reach: [2.8, 4],
  bowed: { nape: [12, 7.4] },
  resting: { nape: [11.4, 3.5], height: 5 },
  raised: { nape: [10.6, 2.6] },
};
const FOX_CUB_RIG: Rig = {
  ...FOX_RIG,
  width: 10,
  height: 7,
  hips: [3.6, 3.5, 1.35],
  waist: [4.8, 3.6, 1.1],
  chest: [5.8, 3.6, 1.3],
  neck: [1, 1],
  nape: [6.4, 2.4],
  head: FOX_CUB,
  tail: [
    [-0.8, 0, 0.6],
    [-2.4, 0.4, 0.8],
    [-3.2, 0.8, 0.5],
  ],
  legs: [0.8, 0.7, 0.5],
  feet: ['d', 'f', 2],
  apart: 1.3,
  reach: [1.6, 2.3],
  bowed: { nape: [6.8, 4.6] },
  resting: { nape: [6.4, 2.4], height: 4 },
};

const DEER_RIG: Rig = {
  width: 27,
  height: 27,
  tones: ['l', 't', 'u'],
  belly: 'w',
  hips: [6.6, 14, 3],
  waist: [11.6, 14.2, 2.7],
  chest: [16.8, 14, 3.3],
  neck: [2.5, 1.7],
  nape: [20.6, 7.8],
  head: DEER_HEAD,
  tail: [
    [-2.4, -1, 0.9],
    [-3.3, 0.6, 0.9],
  ],
  tailTones: ['w', 'w', 'w'],
  legs: [2, 1.5, 0.65],
  feet: ['k', 'n', 1],
  apart: 2.6,
  reach: [4.6, 6.6],
  bowed: { head: DEER_DOWN, nape: [22, 20] },
  resting: { nape: [18.6, 7.8], height: 13 },
};
const FAWN_RIG: Rig = {
  ...DEER_RIG,
  width: 18,
  height: 15,
  coat: { letter: 'w', kind: 'spots' },
  hips: [5, 7, 1.9],
  waist: [7.8, 7, 1.7],
  chest: [10.8, 7, 2],
  neck: [1.5, 1.1],
  nape: [13, 3.4],
  head: FAWN,
  tail: [
    [-1.5, -0.6, 0.6],
    [-2.1, 0.3, 0.6],
  ],
  legs: [1.2, 1, 0.52],
  apart: 1.8,
  reach: [2.8, 4],
  bowed: { nape: [14, 10.6] },
  resting: { nape: [12.4, 3.4], height: 7 },
};

const BOAR_RIG: Rig = {
  width: 23,
  height: 16,
  tones: ['l', 'b', 'd'],
  mane: 'd',
  hips: [6.2, 7.4, 3.8],
  waist: [10, 7, 4.4],
  chest: [13.4, 6.8, 5],
  neck: [4.4, 3.2],
  nape: [15.6, 7.6],
  head: BOAR_HEAD,
  tail: [
    [-3.4, -1, 0.5],
    [-4.4, 1.6, 0.5],
  ],
  tailTones: ['d', 'd', 'd'],
  legs: [2, 1.8, 0.85],
  feet: ['k', 'k', 1],
  apart: 2.4,
  reach: [2.8, 4.5],
  bowed: { nape: [16, 11] },
  resting: { nape: [15.6, 5.6], height: 9 },
};
const PIGLET_RIG: Rig = {
  ...BOAR_RIG,
  width: 12,
  height: 10,
  coat: { letter: 's', kind: 'stripes' },
  hips: [3.8, 4.8, 2],
  waist: [5.4, 4.6, 2.2],
  chest: [6.8, 4.6, 2.3],
  neck: [2, 1.6],
  nape: [7.6, 4.4],
  head: PIGLET,
  tail: [[-2.2, -0.4, 0.5]],
  legs: [1, 0.9, 0.55],
  apart: 1.6,
  reach: [1.7, 2.5],
  bowed: { nape: [8, 6.6] },
  resting: { nape: [7.8, 3.4], height: 5 },
};

const BEAR_RIG: Rig = {
  width: 36,
  height: 25,
  tones: ['l', 'b', 'd'],
  hips: [9, 11, 6.6],
  waist: [16, 11.4, 6.5],
  chest: [22.2, 10, 7],
  neck: [5.6, 4.4],
  nape: [27.4, 9],
  head: BEAR_HEAD,
  tail: [[-6.3, -2, 1]],
  tailTones: ['b', 'b', 'd'],
  legs: [3.9, 3.4, 2.1],
  feet: ['k', 'k', 0],
  apart: 4.6,
  reach: [4.4, 6.2],
  bowed: { nape: [28.4, 17] },
  resting: { nape: [27, 9], height: 15 },
  raised: { nape: [0, 0], height: 28 },
};
const BEAR_CUB_RIG: Rig = {
  ...BEAR_RIG,
  width: 19,
  height: 15,
  hips: [5.2, 6.8, 3.5],
  waist: [8.6, 7, 3.4],
  chest: [11.6, 6.4, 3.6],
  neck: [3, 2.4],
  nape: [13.8, 5.2],
  head: BEAR_CUB,
  tail: [[-3, -1, 0.6]],
  legs: [2.1, 1.9, 1.3],
  apart: 2.4,
  reach: [2.4, 3.4],
  bowed: { nape: [14.4, 9.4] },
  resting: { nape: [13.8, 4.6], height: 8 },
};

export type Beast = Extract<Species, 'deer' | 'boar' | 'fox' | 'wolf' | 'bear'>;

/** So many pictures show one step of all legs. */
export const BEAST_STEPS = 6;

export const BEASTS: Record<
  Beast,
  {
    palette: Palette;
    adult: Rig;
    young: Rig;
    rare?: (rig: Rig) => Picture;
  }
> = {
  deer: { palette: DEER, adult: DEER_RIG, young: FAWN_RIG },
  boar: { palette: BOAR, adult: BOAR_RIG, young: PIGLET_RIG },
  fox: { palette: FOX, adult: FOX_RIG, young: FOX_CUB_RIG, rare: sitting },
  wolf: { palette: WOLF, adult: WOLF_RIG, young: WOLF_CUB_RIG, rare: howling },
  bear: { palette: BEAR, adult: BEAR_RIG, young: BEAR_CUB_RIG, rare: upright },
};

export const isBeast = (species: Species): species is Beast => species in BEASTS;
