import { Sketch, grain, shadeBlobs, type Blob, type Drawing, type Palette } from './art.ts';

/**
 * Trees, bushes and rocks. Leaves have six tones from `i`, where the sun warms them, to `v`, which is
 * in a cold shade. Trunks have `t`, `u` and `w`, and birches also `c` and `b` for their bark.
 */
const TONES = 'ijhgsv';
const WOOD: Palette = { t: '#96693f', u: '#6b4731', w: '#49312b', c: '#ece7da', b: '#b1a8a0' };

export const LEAVES: Palette = {
  ...WOOD,
  i: '#bdd977',
  j: '#94c360',
  h: '#6aa854',
  g: '#47884d',
  s: '#2f6b4a',
  v: '#224f45',
};
export const GOLDEN: Palette = {
  ...WOOD,
  i: '#fce998',
  j: '#f4d066',
  h: '#e3ac43',
  g: '#c68435',
  s: '#9a5e34',
  v: '#704434',
};
export const RED: Palette = {
  ...WOOD,
  i: '#f8bd76',
  j: '#ec934f',
  h: '#d66c3d',
  g: '#b64d36',
  s: '#8a3835',
  v: '#642c35',
};
/** Birches are lighter, and only turn golden. */
export const BIRCH_LEAVES: Palette = {
  ...WOOD,
  i: '#d8e990',
  j: '#b3d675',
  h: '#8bbb60',
  g: '#659c56',
  s: '#477d53',
  v: '#34624d',
};
export const NEEDLES: Palette = {
  ...WOOD,
  i: '#93bd7b',
  j: '#67a06b',
  h: '#45805c',
  g: '#306653',
  s: '#224e49',
  v: '#193a3e',
};
export const PINE_NEEDLES: Palette = {
  ...WOOD,
  t: '#b57548',
  u: '#854f35',
  w: '#5b372f',
  i: '#b1ca75',
  j: '#86ad5f',
  h: '#5e9053',
  g: '#41744d',
  s: '#2d5948',
  v: '#214341',
};
export const STONE: Palette = {
  i: '#ece8dc',
  j: '#d5d1c6',
  h: '#b9b6ae',
  g: '#98979a',
  s: '#757783',
  v: '#575b69',
  m: '#7f9a5c',
};

/** Light from the left, and its roots on both sides. */
function trunk(sketch: Sketch, x: number, top: number, bottom: number, width: number): void {
  for (let y = top; y <= bottom; y++) {
    const more = y === bottom ? 1 : 0;
    for (let at = x - more; at < x + width + more; at++) {
      const share = (at - x + 0.5) / width;
      const tone = width > 2 && grain(at, y >> 1, 3) < 0.22 ? 1 : 0;
      sketch.set(at, y, 'tuw'[Math.min(2, (share < 0.45 ? 0 : share < 0.8 ? 1 : 2) + tone)] ?? 'u');
    }
  }
}

function birchTrunk(sketch: Sketch, x: number, top: number, bottom: number): void {
  for (let y = top; y <= bottom; y++) {
    sketch.set(x, y, y % 5 === 1 ? 'w' : 'c');
    sketch.set(x + 1, y, y % 5 === 3 ? 'w' : 'b');
  }
}

/** Leaves grow in clumps of about this size. */
const [CLUMP_WIDTH, CLUMP_HEIGHT] = [4.6, 3.6] as const;

/** How far a pixel is from the middle of its clump, in parts of a clump. */
function clumpAt(x: number, y: number, seed: number): readonly [number, number] {
  const row = Math.floor(y / CLUMP_HEIGHT);
  let nearest: readonly [number, number] = [0, 0];
  let least = Infinity;
  for (let line = row - 1; line <= row + 1; line++) {
    const column = Math.floor(x / CLUMP_WIDTH);
    for (let place = column - 1; place <= column + 1; place++) {
      const middleX = (place + 0.2 + grain(place, line, seed) * 0.6) * CLUMP_WIDTH;
      const middleY = (line + 0.2 + grain(place, line, seed + 1) * 0.6) * CLUMP_HEIGHT;
      const away = [(x + 0.5 - middleX) / CLUMP_WIDTH, (y + 0.5 - middleY) / CLUMP_HEIGHT] as const;
      const distance = Math.hypot(...away);
      if (distance < least) [least, nearest] = [distance, away];
    }
  }
  return nearest;
}

/**
 * Puts round crowns onto a sketch, the later ones in front. Each of them is round, the whole tree is
 * round, and so is every clump of leaves: that is what makes it look deep.
 */
function canopy(sketch: Sketch, blobs: readonly Blob[], seed: number): void {
  const edge = (pick: (blob: Blob) => number) => blobs.map(pick);
  const [left, right] = [
    Math.min(...edge(([x, , wide]) => x - wide)),
    Math.max(...edge(([x, , wide]) => x + wide)),
  ];
  const [top, bottom] = [
    Math.min(...edge(([, y, , high]) => y - high)),
    Math.max(...edge(([, y, , high]) => y + high)),
  ];
  for (const [cx, cy, rx, ry] of blobs) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const [dx, dy] = [(x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry];
        const [leafX, leafY] = clumpAt(x, y, seed);
        // The clumps stand out at the edge.
        if (Math.hypot(dx, dy) > 1.04 - Math.hypot(leafX, leafY) * 0.26) continue;
        const wholeX = ((x + 0.5 - left) / (right - left)) * 2 - 1;
        const wholeY = ((y + 0.5 - top) / (bottom - top)) * 2 - 1;
        const shade =
          0.48 +
          (dx * 0.16 + dy * 0.24) +
          (wholeX * 0.13 + wholeY * 0.2) +
          (leafX * 0.2 + leafY * 0.34) +
          (grain(x, y, seed + 2) - 0.5) * 0.1;
        const tone = Math.min(TONES.length - 1, Math.max(0, Math.floor(shade * TONES.length)));
        sketch.set(x, y, TONES[tone] ?? 'g');
      }
    }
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
  canopy(sketch, blobs, seed);
  return sketch.toDrawing();
}

const OAK = leafy(
  28,
  31,
  (sketch) => {
    trunk(sketch, 12, 18, 30, 4);
    for (const [x, y] of [
      [10, 20],
      [11, 21],
      [17, 20],
      [16, 21],
    ] as const) {
      sketch.set(x, y, 'w');
    }
  },
  [
    [13.5, 7, 7.6, 7],
    [21.5, 11.5, 6.2, 5.8],
    [6.3, 11.8, 6.2, 5.8],
    [18.5, 16.5, 6.4, 5],
    [9.5, 17, 6.4, 4.8],
    [14, 13, 7, 6],
  ],
  1,
);
const LINDEN = leafy(
  22,
  30,
  (sketch) => {
    trunk(sketch, 9, 19, 29, 3);
  },
  [
    [11, 6.2, 5.4, 6.2],
    [15.6, 11.5, 5.8, 5.8],
    [6.4, 12, 6, 6],
    [14.6, 17, 5.8, 4.8],
    [7.4, 17.6, 5.6, 4.6],
    [11, 12.5, 5.6, 6],
  ],
  12,
);
const BIRCH = leafy(
  18,
  31,
  (sketch) => {
    birchTrunk(sketch, 8, 6, 30);
  },
  [
    [9, 5, 4.2, 5],
    [12.6, 10.5, 4.6, 4.8],
    [5.4, 11.4, 4.8, 4.8],
    [12, 16.8, 4.8, 4.2],
    [6.6, 18, 4.8, 3.8],
  ],
  23,
);

/** Without leaves: branches that divide again and again. */
function bare(width: number, height: number, thick: number, birch: boolean): Drawing {
  const sketch = new Sketch(width, height);
  const middle = Math.floor((width - thick) / 2);
  const grow = (x: number, y: number, angle: number, length: number, seed: number) => {
    for (let step = 0; step < length; step++) {
      const at = [
        Math.round(x + Math.sin(angle) * step),
        Math.round(y - Math.cos(angle) * step),
      ] as const;
      sketch.set(...at, length > 4 ? 't' : 'u');
      if (length > 5) sketch.set(at[0] + 1, at[1], 'w');
    }
    if (length < 3) return;
    const [nextX, nextY] = [x + Math.sin(angle) * length, y - Math.cos(angle) * length];
    const wide = 0.42 + grain(seed, 1) * 0.3;
    grow(nextX, nextY, angle - wide, length * 0.64, seed * 2);
    grow(nextX, nextY, angle + wide, length * 0.64, seed * 2 + 1);
  };
  const fork = Math.floor(height * 0.6);
  const spread = (width / height) * 0.75;
  grow(middle + 0.5, fork + 1, -spread, height * 0.24, 3);
  grow(middle + thick - 1, fork - 1, spread + 0.04, height * 0.24, 4);
  grow(middle + thick / 2 - 0.3, fork, 0.02, height * 0.26, 5);
  if (birch) birchTrunk(sketch, middle, fork - 6, height - 1);
  else trunk(sketch, middle, fork, height - 1, thick);
  return sketch.toDrawing();
}

/** Layers of branches, each one wider than the one above it, and with the tips of twigs below it. */
function spruce(width: number, height: number, layers: number): Drawing {
  const sketch = new Sketch(width, height);
  const middle = width / 2;
  const last = height - 3;
  trunk(sketch, Math.floor(middle) - 1, last - 2, height - 1, 2);
  // From the bottom, because each layer hangs over the one below it.
  for (let layer = layers - 1; layer >= 0; layer--) {
    const reach = ((layer + 1.25) / (layers + 0.25)) * (middle - 0.3);
    const from = Math.max(0, (last * (layer - 0.35)) / layers);
    const to = (last * (layer + 1)) / layers;
    for (let x = 0; x < width; x++) {
      const aside = (x + 0.5 - middle) / reach;
      if (Math.abs(aside) > 1) continue;
      // Twigs hang down in the middle and at some places in between.
      const hang = (1 - aside * aside) * 1.6 + (x % 3 === layer % 3 ? 1 : 0);
      for (let y = Math.floor(from); y < Math.min(last, to - 1.6 + hang); y++) {
        const part = (y + 0.5 - from) / (to - from);
        if (Math.abs(aside) > part * 1.12 + 0.07) continue;
        const shade =
          0.36 +
          aside * 0.24 +
          (part - 0.5) * 0.5 +
          (layer / layers) * 0.1 +
          (grain(x >> 1, y, 4) - 0.5) * 0.24;
        const tone = Math.min(TONES.length - 1, Math.max(0, Math.floor(shade * TONES.length)));
        sketch.set(x, y, TONES[tone] ?? 'g');
      }
    }
  }
  return sketch.toDrawing();
}

const PINE = leafy(
  24,
  32,
  (sketch) => {
    trunk(sketch, 11, 8, 31, 3);
    for (const [x, y] of [
      [8, 17],
      [9, 18],
      [10, 19],
      [16, 15],
      [15, 16],
      [14, 17],
    ] as const) {
      sketch.set(x, y, 'w');
    }
  },
  [
    [12, 5, 7.4, 5],
    [18.2, 11.4, 5.6, 3.8],
    [6, 13.4, 5.8, 3.8],
    [12.6, 10.4, 5.6, 3.6],
  ],
  6,
);

/** Trees that lose their leaves, and those that keep them. */
export const BROADLEAVES = {
  oak: { full: OAK, bare: bare(28, 31, 4, false), width: 20, light: false },
  linden: { full: LINDEN, bare: bare(22, 29, 3, false), width: 16, light: false },
  birch: { full: BIRCH, bare: bare(18, 30, 2, true), width: 12, light: true },
} as const;
export type Broadleaf = keyof typeof BROADLEAVES;
export const CONIFERS = {
  spruce: { drawing: spruce(21, 32, 5), palette: NEEDLES, width: 16 },
  fir: { drawing: spruce(17, 25, 4), palette: NEEDLES, width: 13 },
  pine: { drawing: PINE, palette: PINE_NEEDLES, width: 14 },
} as const;
export type Conifer = keyof typeof CONIFERS;

/** Trees that have just come up. */
export const SEEDLINGS = {
  broad: leafy(
    10,
    13,
    (sketch) => {
      trunk(sketch, 4, 7, 12, 1);
    },
    [
      [5.2, 3.8, 3.6, 3.8],
      [3.6, 6.4, 3.2, 2.8],
      [6.8, 6.8, 2.8, 2.6],
    ],
    9,
  ),
  conifer: spruce(9, 13, 3),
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
  shadeBlobs(sketch, blobs, TONES, 0.14, seed, 0.1);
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
  '....cdd...',
  '....cdd...',
  '...ccdd...',
  '...ccdd...',
  '..cccddd..',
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
