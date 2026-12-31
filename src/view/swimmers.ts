import type { Drawing, Palette } from './art.ts';
import type { DrawnSpecies } from './creatures.ts';

/** Who lives in the water or at its edge. A shoal is drawn with several fish, see `flight.ts`. */

/** The colors of fish as they are seen through the water. */
const FISH: Palette = {
  b: '#2c4f6a',
  l: '#4a7690',
  d: '#1b3549',
  k: '#0f1c26',
  w: '#a9cbd8',
};
/** The young are yellow. */
const DUCK: Palette = {
  b: '#94714d',
  l: '#b8966d',
  d: '#664a30',
  c: '#e9cd66',
  g: '#2b6e4d',
  k: '#15201b',
  w: '#efe6d3',
  n: '#e39a35',
};
const FROG: Palette = {
  b: '#4c8c2c',
  l: '#93c94f',
  d: '#2c5a1c',
  k: '#141d10',
  w: '#e8f0bd',
  n: '#d98f86',
};

const DUCK_BODY: Drawing = [
  '.......ggg..',
  '.......gkgnn',
  '.......gggn.',
  'd......ww...',
  'dlbbbbbbb...',
  '.lbbbbbbbb..',
  '.dbbbbbbw...',
  '..wwwwww....',
];
const DUCKLING: Drawing = ['...cc..', '...ckn.', 'c.ccc..', 'ccccc..', '.ccc...'];

export const SWIMMERS: Record<'fish' | 'duck' | 'frog', DrawnSpecies> = {
  fish: {
    palette: FISH,
    adult: {
      stand: ['d.lbbb..', 'ddbbbbkb', 'd.wwww..'],
      walk: ['.d.bbb..', '.dbbbbkb', 'd..www..'],
      stride: ['..lbbb..', 'ddbbbbkb', '..wwww..'],
      pass: ['d..bbb..', '.dbbbbkb', '.d.www..'],
      eat: ['..lbbb..', 'dbbbbbkb', 'd..wwwwb'],
      sleep: ['..lbbb..', 'ddbbbbkb', '..wwww..'],
    },
    young: {
      stand: ['.bb..', 'dbbkb', '.ww..'],
      walk: ['.bb..', 'dbbkb', 'd.w..'],
      stride: ['.bb..', '.bbkb', '.ww..'],
      pass: ['dbb..', '.bbkb', '..w..'],
      eat: ['.bb..', 'dbbbb', '..wkb'],
      sleep: ['.bb..', 'dbbkb', '.ww..'],
    },
  },
  duck: {
    palette: DUCK,
    adult: {
      stand: [...DUCK_BODY, '....n..n....', '....nn.nn...'],
      walk: [...DUCK_BODY, '...n....n...', '...nn...nn..'],
      stride: [...DUCK_BODY, '..n......n..', '..nn.....nn.'],
      pass: [...DUCK_BODY, '.....nn.....', '.....nnn....'],
      eat: [
        '............',
        'd...........',
        'dlbbbbb.....',
        '.lbbbbbbbgg.',
        '.dbbbbbbggkg',
        '..wwwwwwgggn',
        '....n..n..n.',
        '....nn.nn...',
      ],
      sleep: [
        '....ggg.....',
        'd..bgggb....',
        'dlbbbnnbb...',
        '.lbbbbbbbb..',
        '.dbbbbbbw...',
        '..wwwwww....',
      ],
    },
    young: {
      stand: [...DUCKLING, '..n.n..'],
      walk: [...DUCKLING, '.n..n..'],
      stride: [...DUCKLING, 'n....n.'],
      pass: [...DUCKLING, '..nn...'],
      eat: ['c......', 'ccccc..', '.ccccc.', '..cckcn', '..n.n..'],
      sleep: ['.ccc...', 'ccccc..', 'cccccn.', '.ccc...'],
    },
  },
  frog: {
    palette: FROG,
    adult: {
      stand: ['....bk..', '..lbbbb.', '.lbbbbbw', 'dbbdbww.', 'ddd.dd..'],
      walk: ['.....bk.', '..lbbbbb', '.lbbbbw.', 'dbb.bd..', 'dd...d..'],
      stride: ['......bk', '..llbbbb', 'dbbbbbbw', 'dd...dd.'],
      pass: ['.....bk.', '.llbbbbb', 'dbbbbbw.', 'd.d..dd.'],
      eat: ['....bk..', '.lbbbbb.', '.bbbbbbn', 'dbbdbww.', 'ddd.dd..'],
      sleep: ['..lbbb..', '.lbbbbbb', 'dbbbbbbw', 'dddddd..'],
    },
    young: {
      stand: ['..bk.', '.lbbb', 'dbbw.', 'dd.d.'],
      walk: ['..bk.', '.lbbb', 'dbb..', 'd..d.'],
      stride: ['...bk', '.lbbb', 'dbb.d'],
      pass: ['..bk.', '.lbbb', 'dbb.d'],
      eat: ['..bk.', '.lbbn', 'dbbw.', 'dd.d.'],
      sleep: ['.lbb.', 'lbbbb', 'dddd.'],
    },
  },
};
