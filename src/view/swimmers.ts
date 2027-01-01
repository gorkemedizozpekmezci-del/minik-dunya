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
  '......gg..',
  '......gknn',
  'd.....gw..',
  'dlbbbbbb..',
  '.lbbbbbb..',
  '.dwwwww...',
];
const DUCKLING: Drawing = ['...cc.', '...ckn', 'cccc..', '.ccc..'];

export const SWIMMERS: Record<'fish' | 'duck' | 'frog', DrawnSpecies> = {
  fish: {
    palette: FISH,
    adult: {
      stand: ['d.lbb..', 'dbbbbkb', 'd.www..'],
      walk: ['.dbbb..', '.bbbbkb', 'd.www..'],
      stride: ['..lbb..', 'dbbbbkb', '..www..'],
      pass: ['d.bbb..', '.bbbbkb', '.dwww..'],
      eat: ['..lbb..', 'dbbbbkb', 'd.wwwb.'],
      sleep: ['..lbb..', 'dbbbbkb', '..www..'],
    },
    young: {
      stand: ['.bb.', 'dbkb'],
      walk: ['.bb.', '.bkb'],
      stride: ['dbb.', '.bkb'],
      pass: ['.bb.', 'dbkb'],
      eat: ['.bb.', 'dbbk'],
      sleep: ['.bb.', 'dbkb'],
    },
  },
  duck: {
    palette: DUCK,
    adult: {
      stand: [...DUCK_BODY, '...n.n....', '...nn.nn..'],
      walk: [...DUCK_BODY, '..n...n...', '..nn..nn..'],
      stride: [...DUCK_BODY, '.n....n...', '.nn...nn..'],
      pass: [...DUCK_BODY, '....n.....', '....nn....'],
      eat: [
        'd.........',
        'dlbbbb....',
        '.lbbbbbgg.',
        '.dbbbbbgkn',
        '..wwww.gnn',
        '...n.n....',
        '...nn.nn..',
      ],
      sleep: ['...ggg....', 'd..bggb...', 'dlbbnnbb..', '.lbbbbbb..', '..wwwww...'],
    },
    young: {
      stand: [...DUCKLING, '.n.n..'],
      walk: [...DUCKLING, '.n..n.'],
      stride: [...DUCKLING, 'n...n.'],
      pass: [...DUCKLING, '..nn..'],
      eat: ['c.....', 'cccc..', '.ccckn', '.n.n..'],
      sleep: ['.ccc..', 'ccccc.', 'ccccn.', '.ccc..'],
    },
  },
  frog: {
    palette: FROG,
    adult: {
      stand: ['...bk.', '.lbbbw', 'dbbdw.', 'dd.dd.'],
      walk: ['...bk.', '.lbbbw', 'dbbbw.', 'd...d.'],
      stride: ['....bk', '.lbbbb', 'dbbbw.', 'd...dd'],
      pass: ['...bk.', 'llbbbw', 'dbbw..', 'd..d..'],
      eat: ['...bk.', '.lbbbn', 'dbbdw.', 'dd.dd.'],
      sleep: ['.lbbb.', 'lbbbbw', 'ddddd.'],
    },
    young: {
      stand: ['..bk', '.lbb', 'dd.d'],
      walk: ['..bk', '.lbb', 'dd..'],
      stride: ['..bk', 'lbbb', '.d.d'],
      pass: ['..bk', '.lbb', '.d.d'],
      eat: ['..bk', '.lbn', 'dd.d'],
      sleep: ['.lb.', 'lbbb', 'ddd.'],
    },
  },
};
