import { Sketch, grain, shadeBlobs, type Blob, type Drawing, type Palette } from './art.ts';

/**
 * Trees, bushes and rocks. Leaves have five tones from `j`, the lightest, to `v`. Trunks have `t` and
 * `u`, and birches also `c` and `b` for their bark.
 */
const TONES = 'jhgsv';
const WOOD: Palette = { t: '#7a5535', u: '#5b3d27', c: '#e9e4d8', b: '#b3aa9c' };

export const LEAVES: Palette = {
  ...WOOD,
  j: '#9ccb74',
  h: '#74b05f',
  g: '#4f9350',
  s: '#357544',
  v: '#265a39',
};
export const GOLDEN: Palette = {
  ...WOOD,
  j: '#f6da78',
  h: '#e9bd4f',
  g: '#d39a35',
  s: '#ad742a',
  v: '#855623',
};
export const RED: Palette = {
  ...WOOD,
  j: '#f2a263',
  h: '#df7c43',
  g: '#c65f35',
  s: '#9c452c',
  v: '#753223',
};
/** Birches are lighter, and only turn golden. */
export const BIRCH_LEAVES: Palette = {
  ...WOOD,
  j: '#bcdc82',
  h: '#96c468',
  g: '#6fa957',
  s: '#4f8b4b',
  v: '#3a6f40',
};
export const NEEDLES: Palette = {
  ...WOOD,
  j: '#6fa877',
  h: '#4a8a60',
  g: '#34704f',
  s: '#24553d',
  v: '#1a4131',
};
export const PINE_NEEDLES: Palette = {
  ...WOOD,
  t: '#a86a42',
  u: '#7d4a30',
  j: '#8db56a',
  h: '#649857',
  g: '#467c4a',
  s: '#30613e',
  v: '#234a32',
};
export const STONE: Palette = {
  j: '#dcd9d0',
  h: '#c3c0b6',
  g: '#a5a298',
  s: '#827f77',
  v: '#63605a',
  m: '#7f9a5c',
};

function trunk(sketch: Sketch, x: number, top: number, bottom: number, width: number): void {
  for (let y = top; y <= bottom; y++) {
    // Wider at the roots.
    const more = y === bottom ? 1 : 0;
    for (let at = x - more; at < x + width + more; at++) {
      sketch.set(at, y, at < x + width / 2 ? 't' : 'u');
    }
  }
}

function birchTrunk(sketch: Sketch, x: number, top: number, bottom: number): void {
  for (let y = top; y <= bottom; y++) {
    sketch.set(x, y, y % 4 === 1 ? 'u' : 'c');
    sketch.set(x + 1, y, y % 4 === 3 ? 'u' : 'b');
  }
}

function leafy(
  width: number,
  height: number,
  wood: (sketch: Sketch) => void,
  blobs: readonly Blob[],
  seed: number,
): Drawing {
  const sketch = new Sketch(width, height);
  wood(sketch);
  shadeBlobs(sketch, blobs, TONES, 0.38, seed);
  return sketch.toDrawing();
}

const OAK = leafy(
  20,
  22,
  (sketch) => {
    trunk(sketch, 9, 14, 21, 3);
  },
  [
    [10, 6.5, 6.5, 6],
    [15, 9.5, 4.6, 4.4],
    [5, 9.5, 4.8, 4.4],
    [10.5, 12, 5.5, 4.2],
  ],
  1,
);
const LINDEN = leafy(
  16,
  21,
  (sketch) => {
    trunk(sketch, 7, 14, 20, 2);
  },
  [
    [8, 5, 4.6, 4.8],
    [11, 9.5, 4.6, 4.6],
    [5.2, 10, 4.8, 4.8],
    [8.5, 12.5, 5, 3.6],
  ],
  2,
);
const BIRCH = leafy(
  13,
  22,
  (sketch) => {
    birchTrunk(sketch, 6, 5, 21);
  },
  [
    [6.6, 4, 3.4, 4],
    [8.8, 8.5, 3.4, 3.6],
    [4.2, 9.5, 3.6, 3.6],
    [7.6, 13, 4, 3],
  ],
  3,
);

/** Without leaves: branches that divide again and again. */
function bare(width: number, height: number, birch: boolean): Drawing {
  const sketch = new Sketch(width, height);
  const middle = Math.floor(width / 2) - 1;
  const grow = (x: number, y: number, angle: number, length: number, seed: number) => {
    for (let step = 0; step < length; step++) {
      const at = [
        Math.round(x + Math.sin(angle) * step),
        Math.round(y - Math.cos(angle) * step),
      ] as const;
      sketch.set(...at, length > 4 ? 't' : 'u');
    }
    if (length < 3) return;
    const [nextX, nextY] = [x + Math.sin(angle) * length, y - Math.cos(angle) * length];
    const wide = 0.42 + grain(seed, 1) * 0.3;
    grow(nextX, nextY, angle - wide, length * 0.72, seed * 2);
    grow(nextX, nextY, angle + wide, length * 0.72, seed * 2 + 1);
    if (length > 4) grow(nextX, nextY, angle + 0.1, length * 0.6, seed * 2 + 7);
  };
  const fork = Math.floor(height * 0.62);
  grow(middle + 0.5, fork, -0.62, height * 0.25, 3);
  grow(middle + 1, fork - 1, 0.66, height * 0.25, 4);
  grow(middle + 0.7, fork, 0.02, height * 0.27, 5);
  if (birch) birchTrunk(sketch, middle, fork - 4, height - 1);
  else trunk(sketch, middle, fork, height - 1, 2);
  return sketch.toDrawing();
}

/** Layers of branches, each one wider than the one above it. */
function spruce(width: number, height: number, layers: number): Drawing {
  const sketch = new Sketch(width, height);
  const middle = width / 2;
  const last = height - 3;
  trunk(sketch, Math.floor(middle) - 1, last - 1, height - 1, 2);
  const each = last / layers;
  for (let y = 0; y < last; y++) {
    const part = (y % each) / each;
    const half = 0.7 + ((Math.floor(y / each) + part * 1.7) / (layers + 0.7)) * (middle - 0.7);
    for (let x = 0; x < width; x++) {
      const aside = (x + 0.5 - middle) / half;
      if (Math.abs(aside) > 1) continue;
      // Every layer is darker below the one above it.
      const tone = 0.5 + aside * 0.34 - part * 0.25 + (grain(x, y, 4) - 0.5) * 0.3;
      sketch.set(x, y, TONES[Math.min(4, Math.max(0, Math.floor(tone * 5 + 0.6)))] ?? 'g');
    }
  }
  return sketch.toDrawing();
}

const PINE = leafy(
  17,
  23,
  (sketch) => {
    trunk(sketch, 8, 6, 22, 2);
    for (const [x, y] of [
      [6, 12],
      [7, 13],
      [11, 11],
      [10, 12],
    ] as const) {
      sketch.set(x, y, 'u');
    }
  },
  [
    [8.5, 4, 5.4, 3.6],
    [12.8, 8.2, 3.9, 2.7],
    [4.2, 9.4, 4, 2.7],
    [8.8, 7.6, 3.8, 2.4],
  ],
  6,
);

/** Trees that lose their leaves, and those that keep them. */
export const BROADLEAVES = {
  oak: { full: OAK, bare: bare(20, 22, false), width: 14, light: false },
  linden: { full: LINDEN, bare: bare(16, 20, false), width: 12, light: false },
  birch: { full: BIRCH, bare: bare(14, 21, true), width: 9, light: true },
} as const;
export type Broadleaf = keyof typeof BROADLEAVES;
export const CONIFERS = {
  spruce: { drawing: spruce(15, 22, 4), palette: NEEDLES, width: 12 },
  fir: { drawing: spruce(13, 17, 3), palette: NEEDLES, width: 10 },
  pine: { drawing: PINE, palette: PINE_NEEDLES, width: 11 },
} as const;
export type Conifer = keyof typeof CONIFERS;

/** Trees that have just come up. */
export const SEEDLINGS = {
  broad: leafy(
    8,
    10,
    (sketch) => {
      trunk(sketch, 3, 5, 9, 1);
    },
    [
      [4, 3, 2.8, 3],
      [2.8, 5, 2.2, 2],
    ],
    9,
  ),
  conifer: spruce(7, 10, 2),
} as const;

/** Where berries hang. The more there are, the more of these are shown. */
type Berries = readonly (readonly [x: number, y: number])[];
interface BushArt {
  drawing: Drawing;
  palette: Palette;
  berry: string;
  berries: Berries;
}
const NO_WOOD = () => undefined;
export const BUSHES: readonly BushArt[] = [
  {
    drawing: leafy(
      12,
      9,
      NO_WOOD,
      [
        [6, 3.9, 3.8, 3.8],
        [9, 5.6, 2.9, 3.2],
        [3, 5.6, 3, 3.2],
      ],
      7,
    ),
    palette: LEAVES,
    berry: '#c22f4f',
    berries: [
      [4, 2],
      [8, 5],
      [2, 5],
      [6, 4],
      [5, 6],
      [9, 4],
      [3, 7],
      [7, 2],
    ],
  },
  {
    // Lower, with dark berries.
    drawing: leafy(
      12,
      8,
      NO_WOOD,
      [
        [3.4, 3.9, 3.3, 3.4],
        [8.4, 3.6, 3.4, 3.4],
        [6, 5.2, 4.4, 2.7],
      ],
      8,
    ),
    palette: BIRCH_LEAVES,
    berry: '#4a3f9a',
    berries: [
      [3, 2],
      [8, 2],
      [5, 5],
      [10, 4],
      [2, 4],
      [7, 4],
      [9, 6],
      [4, 6],
    ],
  },
];

function stone(width: number, height: number, blobs: readonly Blob[], seed: number): Drawing {
  const sketch = new Sketch(width, height);
  shadeBlobs(sketch, blobs, TONES, 0.16, seed);
  // Moss on the side without sun.
  for (let y = height - 3; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (sketch.get(x, y) !== '.' && grain(x, y, seed) < 0.16) sketch.set(x, y, 'm');
    }
  }
  return sketch.toDrawing();
}
export const ROCKS: readonly { drawing: Drawing; width: number }[] = [
  {
    drawing: stone(
      14,
      8,
      [
        [8, 4.4, 5.8, 4.2],
        [4, 5.6, 3.8, 2.7],
      ],
      11,
    ),
    width: 14,
  },
  {
    drawing: stone(
      13,
      11,
      [
        [7, 5.4, 4.4, 5.2],
        [10, 8, 2.9, 2.9],
        [3, 8.6, 2.8, 2.4],
      ],
      12,
    ),
    width: 13,
  },
  {
    drawing: stone(
      14,
      6,
      [
        [3.4, 3.6, 3.2, 2.5],
        [9.6, 3, 4, 3],
      ],
      13,
    ),
    width: 14,
  },
];

/** What a fire leaves of a tree. */
export const STUMP: Drawing = [
  '....c.....',
  '....cc..c.',
  '.c..cd.cc.',
  '.cc.cd.c..',
  '..cccdcc..',
  '....cdd...',
  '....cd....',
  '....cd....',
  '....cd....',
  '...ccdd...',
];
export const COAL: Palette = { c: '#3a332f', d: '#544a43' };

/** What a tornado leaves of a tree. */
export const LOG: Drawing = [
  '..............gh..',
  '....b........ghhg.',
  '.....b...b..gghgg.',
  '.bbllllllbllllghg.',
  'brrbllllllllllbgh.',
  'brrbbbllbbbllbbbg.',
  '.bbbbbbbbbbbbbb...',
];
export const BARK: Palette = {
  b: '#5f4128',
  l: '#8a6340',
  r: '#d9b98a',
  g: '#4f7d46',
  h: '#6b9a55',
};
