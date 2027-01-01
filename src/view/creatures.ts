import type { Species } from '../sim/index.ts';
import type { Drawing, Palette } from './art.ts';
import type { Beast } from './beasts.ts';
import { FLYERS } from './flyers.ts';
import { SWIMMERS } from './swimmers.ts';

/** What is drawn by hand. The other pictures are made from these. */
export interface Drawn {
  stand: Drawing;
  /** From the ground, up, and through the air. */
  walk: Drawing;
  stride: Drawing;
  pass: Drawing;
  eat: Drawing;
  sleep: Drawing;
  rare?: Drawing;
}

export interface DrawnSpecies {
  palette: Palette;
  adult: Drawn;
  young: Drawn;
}

const RABBIT: Palette = {
  b: '#a98763',
  l: '#c2a27d',
  d: '#7d6046',
  k: '#2b211b',
  w: '#f7efe2',
  n: '#d98f86',
};
const SQUIRREL: Palette = {
  r: '#b5562a',
  l: '#d17c45',
  e: '#84391b',
  k: '#2b1a14',
  w: '#fbeedd',
  n: '#3a221a',
  c: '#8a5a2b',
};

/** The small ones. The large ones are in `beasts.ts`. */
export const DRAWN: Record<Exclude<Species, Beast>, DrawnSpecies> = {
  ...FLYERS,
  ...SWIMMERS,
  rabbit: {
    palette: RABBIT,
    adult: {
      stand: [
        '.....b.d.',
        '.....bnd.',
        '.....bbb.',
        '.lll.bkbn',
        'lbbbbbbb.',
        'wbbdbbbw.',
        '.bbbdbbw.',
        '.ddd.dd..',
      ],
      walk: ['.....dd..', '.lll.bbb.', 'lbbbbbkbn', 'wbbbbbbb.', '.dbbbbw..', '.dd..dd..'],
      stride: ['....dd...', '.lllbbb..', 'lbbbbbkbn', 'wbbbbbbb.', 'dd....dd.', '.........'],
      pass: ['...ddd...', '.lllbbb..', 'lbbbbbkbn', 'wbbbbbbb.', '.dd..dd..', '.........'],
      eat: ['.lll.dd..', 'lbbbbbbb.', 'wbdbbbkbn', 'wbbdbbbb.', '.ddd.dd..'],
      sleep: ['.llldd...', 'lbbbbbbb.', 'wbbdbbdbn', '.ddddddd.'],
      rare: [
        '...b.d.',
        '...bnd.',
        '...bbb.',
        '..bbkbn',
        '..bbbb.',
        '.lbbww.',
        '.bbwdw.',
        'wbbwdw.',
        'wbdbbb.',
        '.ddddd.',
      ],
    },
    young: {
      stand: ['...b.d', '.l.bkn', 'lbbbb.', 'wbbbw.', '.dd.d.'],
      walk: ['...dd.', '.lbbkn', 'wbbbb.', '.d..d.'],
      stride: ['..dd..', '.lbbkn', 'wbbbb.', 'd...d.', '......'],
      pass: ['..dd..', '.lbbkn', 'wbbbb.', '.d.d..', '......'],
      eat: ['.l.d..', 'lbbbb.', 'wbbbkn', '.dd.d.'],
      sleep: ['.lld..', 'wbbdb.', '.dddd.'],
    },
  },
  squirrel: {
    palette: SQUIRREL,
    adult: {
      stand: ['.le.....', 'lree..e.', 'lrre.rrr', '.lre.rkn', '.lrrrrr.', '..rrrww.', '..ee.e..'],
      walk: ['......e.', 'll...rr.', 'lrrlrrkn', '.rrrrrr.', '..ee.e..'],
      stride: ['......e.', '.ll..rr.', 'lrrrrrkn', '.errrrr.', '.e....e.', '........'],
      pass: ['......e.', 'll.l.rr.', 'lrrrrrkn', '.errrr..', '..ee.e..', '........'],
      eat: ['.le.....', 'lree....', 'lrre.e..', '.lrrrrr.', '.lrrrrkn', '..ee.e..'],
      sleep: ['..lll...', '.lrrrre.', 'lrrerrrn', '.eeeeee.'],
      rare: ['.le.....', 'lree.e..', 'lrre.rr.', '.lre.rkn', '.lrrrwcc', '.lrrrww.', '..eeee..'],
    },
    young: {
      stand: ['.l...', 'lr.e.', 'lrrkn', '.rrw.', '.e.e.'],
      walk: ['...e.', 'lr.rr', '.rrkn', '.e.e.'],
      stride: ['...e.', 'llrrr', '.rrkn', 'e...e', '.....'],
      pass: ['...e.', 'llrrr', '.rrkn', '.ee..', '.....'],
      eat: ['.l...', 'lrre.', '.rrrr', '.rrkn', '.e.e.'],
      sleep: ['.lll.', 'lrrrr', '.eee.'],
    },
  },
};
