import { PLANT_LEVELS } from '../live/frame.ts';
import { forSpecies, type Species } from '../sim/index.ts';

/**
 * All drawings of the app. A letter is a pixel in a color of the palette, a dot is nothing. Animals
 * look to the right, and stand on the lowest row.
 */
type Drawing = readonly string[];
type Palette = Record<string, string>;

export type Pose = 'stand' | 'walk' | 'stride' | 'eat' | 'sleep';
type Poses = Record<Pose, Drawing>;

const RABBIT: Palette = {
  b: '#a98763',
  l: '#c2a27d',
  d: '#7d6046',
  k: '#2b211b',
  w: '#f7efe2',
  n: '#d98f86',
};
const FOX: Palette = {
  o: '#d9692b',
  l: '#ea8745',
  e: '#ab4b1c',
  k: '#2b1a14',
  w: '#fbeedd',
  d: '#4a2c20',
};
const DEER: Palette = {
  t: '#b57a45',
  l: '#cf9a62',
  u: '#8f6033',
  a: '#6d4b2c',
  k: '#2b211b',
  w: '#f3e3c8',
  n: '#3a2a20',
};
const WOLF: Palette = {
  g: '#868d96',
  l: '#a5acb3',
  e: '#5b626c',
  k: '#1f2226',
  w: '#e9ebec',
  d: '#3c4149',
};

interface AnimalArt {
  palette: Palette;
  adult: Poses;
  young: Poses;
}

const ANIMALS: Record<Species, AnimalArt> = {
  rabbit: {
    palette: RABBIT,
    adult: {
      stand: [
        '.......b.d..',
        '.......bnd..',
        '.......bnd..',
        '.......bbbb.',
        '..lll..bbkbn',
        '.lbbbbbbbbb.',
        '.bbbbbbbbw..',
        'wbbdbbbbbw..',
        'wbbbdbbbb...',
        '.dddd..dd...',
      ],
      walk: [
        '.......dd...',
        '......bbb...',
        '..llll..bbb.',
        '.lbbbbbbbkbn',
        'wbbbbbbbbbb.',
        'wbbbbbbbww..',
        '.dbbbbbb....',
        '.dd...dd....',
      ],
      stride: [
        '......dd....',
        '.....bbbb...',
        '..lllll.bbb.',
        '.lbbbbbbbkbn',
        'wbbbbbbbbbb.',
        '.bbbbbbbww..',
        'dd......dd..',
        'd........dd.',
        '............',
      ],
      eat: [
        '..llll......',
        '.lbbbbb.dd..',
        '.bbbbbbbbbb.',
        'wbbdbbbbbkb.',
        'wbbbdbbbbbbn',
        '.dddd..dd...',
      ],
      sleep: ['..lllll.....', '.lbbbbbbdd..', 'wbbbbbbbbbb.', 'wbbdbbbbbdbn', '.ddddddddd..'],
    },
    young: {
      stand: ['....b.d', '....bbb', '.ll.bkn', 'wbbbbb.', '.bbbbw.', '.dd.d..'],
      walk: ['....dd.', '.lllbb.', 'wbbbbkn', '.bbbbb.', '.d..d..'],
      stride: ['...dd..', '.lllbb.', 'wbbbbkn', '.bbbbb.', 'd....d.', '.......'],
      eat: ['.ll.d..', '.bbbbb.', 'wbbbbkn', '.dd.d..'],
      sleep: ['.llld..', 'wbbbbb.', '.ddddd.'],
    },
  },
  deer: {
    palette: DEER,
    adult: {
      stand: [
        '............a...a.',
        '.............a.a..',
        '..............ta..',
        '............utttt.',
        '.............ttkt.',
        '.............ttttn',
        '............ttw...',
        '.lllllllltttttw...',
        'wtltltlttttttt....',
        'wttttttttttttt....',
        '.ttttttttttttw....',
        '.uwwtttttttuw.....',
        '.uu..u...uu.u.....',
        '.t...u...t..u.....',
        '.t...u...t..u.....',
        '.t...u...t..u.....',
        '.k...k...k..k.....',
      ],
      walk: [
        '............a...a.',
        '.............a.a..',
        '..............ta..',
        '............utttt.',
        '.............ttkt.',
        '.............ttttn',
        '............ttw...',
        '.lllllllltttttw...',
        'wtltltlttttttt....',
        'wttttttttttttt....',
        '.ttttttttttttw....',
        '.uwwtttttttuw.....',
        '.uu.uu....u.tu....',
        '.t...u....u..t....',
        't.....u..u...t....',
        't.....u..u....t...',
        'k.....k..k....k...',
      ],
      stride: [
        '..............a..a.',
        '..............a.a..',
        '...............ta..',
        '.............utttt.',
        '..............ttkt.',
        '.............tttttn',
        '..lllllllltttttw...',
        'wtltltlttttttt.....',
        'wtttttttttttt......',
        '.tttttttttttw......',
        '.uwttttttttuw......',
        '.tu.......uut......',
        'tu.........uutt....',
        't...........uu.tt..',
        'k.............k.k..',
      ],
      eat: [
        '.lllllllltt.......',
        'wtltltltttttt.....',
        'wtttttttttttt.....',
        '.tttttttttttttt...',
        '.uwwttttttttttt...',
        '.uu..u...uuttttt..',
        '.t...u...t.utttta.',
        '.t...u...t.ut.tkta',
        '.t...u...t..u.ttt.',
        '.k...k...k..k..tn.',
      ],
      sleep: [
        '...........a..a.',
        '...........a.a..',
        '............ta..',
        '..........utttt.',
        '...llllll..ttktn',
        '..lltltltttttt..',
        '.wttttttttttw...',
        '.wttttttttttt...',
        '..uutttttttuuk..',
        '...kuuuukuuu....',
      ],
    },
    young: {
      stand: [
        '........u.t.',
        '........ttt.',
        '........tktn',
        '.lllll.tt...',
        'wtwtwtttt...',
        '.tttttttw...',
        '.uttttut....',
        '.t.u..tu....',
        '.t.u..tu....',
        '.k.k..kk....',
      ],
      walk: [
        '........u.t.',
        '........ttt.',
        '........tktn',
        '.lllll.tt...',
        'wtwtwtttt...',
        '.tttttttw...',
        '.uttttut....',
        '.tu..u.t....',
        't..u.u..t...',
        'k..k.k..k...',
      ],
      stride: [
        '.........u.t.',
        '.........ttt.',
        '..lllll..tktn',
        'wtwtwttttt...',
        '.ttttttttw...',
        '.utttttut....',
        'tu.....utt...',
        'k........kk..',
      ],
      eat: [
        '.lllll.....',
        'wtwtwttt...',
        '.tttttttt..',
        '.uttttuttt.',
        '.t.u..tutkt',
        '.t.u..tu.tn',
        '.k.k..kk...',
      ],
      sleep: ['.......u.t.', '..llll.tttt', '.wtwtwttktn', '.tttttttt..', '..uukkuuk..'],
    },
  },
  fox: {
    palette: FOX,
    adult: {
      stand: [
        '...........e..e.',
        '...........oe.oe',
        '...........ooooo',
        'lo........lookok',
        'wooo.lllllloooww',
        '.wooooooooooowk.',
        '...ooooooooow...',
        '...eoooooooo....',
        '...ee.....oe....',
        '...d.d...d.d....',
        '...d.d...d.d....',
      ],
      walk: [
        '...........e..e.',
        '...........oe.oe',
        '...........ooooo',
        'lo........lookok',
        'wooo.lllllloooww',
        '.wooooooooooowk.',
        '...ooooooooow...',
        '...eoooooooo....',
        '...ee.....oe....',
        '....dd...dd.....',
        '....d.d..d.d....',
      ],
      stride: [
        '...........e..e.',
        '...........oe.oe',
        '...........ooooo',
        'llo.......lookok',
        'wwooolllllloooww',
        '..ooooooooooowk.',
        '...ooooooooow...',
        '..eeoooooooo....',
        '..dd......ooe...',
        '.d..d....d...d..',
        'd....d..d.....d.',
      ],
      eat: [
        'lo..............',
        'wooo.lllll......',
        '.wooooooooo.e..e',
        '...oooooooooe.oe',
        '...eooooooooooo.',
        '...ee.....ookok.',
        '...d.d...d.ooww.',
        '...d.d...d..wk..',
      ],
      sleep: [
        '...llllll.......',
        '..looooooo..e..e',
        '.ooooooooooooeoo',
        '.oooooooooooooo.',
        '.wwoooooooododw.',
        '..wwwooooooowwk.',
      ],
    },
    young: {
      stand: ['.......e.e', 'l......ooo', 'wo.lllokok', '.woooooowk', '..eooooo..', '..d.d.d.d.'],
      walk: ['.......e.e', 'l......ooo', 'wo.lllokok', '.woooooowk', '..eooooo..', '...dd..dd.'],
      stride: ['.......e.e', 'll.....ooo', 'wwolllokok', '..oooooowk', '..eooooo..', '.d.d..d..d'],
      eat: ['l..lll....', 'wooooooe.e', '..eooooooo', '..d.d.okok', '..d.d.d.wk'],
      sleep: ['..lllle.e.', '.ooooooooo', '.wwoooodow', '..wwwooww.'],
    },
  },
  wolf: {
    palette: WOLF,
    adult: {
      stand: [
        '.............e..e..',
        '.............ge.ge.',
        '.............ggggg.',
        '............ggkgkg.',
        'eg....lllllgggggwwk',
        'egg.llggggggggwww..',
        '.gggggggggggggww...',
        '..eggggggggggww....',
        '...ggggggggggw.....',
        '...ggewwwwwggg.....',
        '...ge......eg......',
        '...g.e....g.e......',
        '...g.e....g.e......',
        '...w.w....w.w......',
      ],
      walk: [
        '.............e..e..',
        '.............ge.ge.',
        '.............ggggg.',
        '............ggkgkg.',
        'eg....lllllgggggwwk',
        'egg.llggggggggwww..',
        '.gggggggggggggww...',
        '..eggggggggggww....',
        '...ggggggggggw.....',
        '...ggewwwwwggg.....',
        '...gee.....eeg.....',
        '..g..e....e..g.....',
        '..g...e...e..g.....',
        '..w...w..w...w.....',
      ],
      stride: [
        '..............e..e..',
        '..............ge.ge.',
        '..............ggggg.',
        '.............ggkgkg.',
        '......llllllgggggwwk',
        'egggllggggggggwww...',
        'eegggggggggggggw....',
        '...ggggggggggww.....',
        '...gggggggggww......',
        '..gge.wwwwweggg.....',
        '.gg.........ee.gg...',
        'gg...........ee.gg..',
        'w..............w.w..',
      ],
      eat: [
        'eg....lllll........',
        'egg.lllgggggg......',
        '.ggggggggggggg.....',
        '..eggggggggggge..e.',
        '...gggggggggggge.ge',
        '...ggewwwwggggggggg',
        '...ge......eggkgkg.',
        '...g.e....g.ggggww.',
        '...g.e....g..ewwk..',
        '...w.w....w.w......',
      ],
      sleep: [
        '...lllllll........',
        '..lggggggggg.e..e.',
        '.gggggggggggggeggg',
        '.gggggggggggggggg.',
        '.eggggggggggdgdgg.',
        '.eeeggggggggggwwk.',
        '..wweeeeeeeewww...',
      ],
    },
    young: {
      stand: [
        '........e.e.',
        '........ggg.',
        'g......gkgk.',
        'eg.lllggggwk',
        '.egggggggw..',
        '..ggggggg...',
        '..eg...eg...',
        '..w.w..w.w..',
      ],
      walk: [
        '........e.e.',
        '........ggg.',
        'g......gkgk.',
        'eg.lllggggwk',
        '.egggggggw..',
        '..ggggggg...',
        '..ge...ge...',
        '.w..w.w..w..',
      ],
      stride: [
        '........e.e.',
        '........ggg.',
        '.......gkgk.',
        'eegllllgggwk',
        '..gggggggw..',
        '..ggggggg...',
        '.ge.....eg..',
        'w.........w.',
      ],
      eat: [
        'g..lll.....',
        'egggggg.e.e',
        '..ggggggggg',
        '..eg..ggkgk',
        '..g.e.gegww',
        '..w.w.w..k.',
      ],
      sleep: ['...llll.e.e.', '.ggggggggggg', '.ggggggdgdg.', '.eegggggwwk.', '..wweeeww...'],
    },
  },
};

const LEAVES: Palette = { h: '#79b465', g: '#4c9150', s: '#2f6b40', t: '#7a5535', u: '#5b3d27' };
const NEEDLES: Palette = { ...LEAVES, h: '#4f8f63', g: '#357350', s: '#22523b' };
const STONE: Palette = { h: '#c9c6bd', g: '#a5a298', s: '#7c7a73' };

const BROADLEAF: Drawing = [
  '.....gggggg.....',
  '...gghhhhggg....',
  '..ghhhhhggggg...',
  '..ghhhgggggggs..',
  '.gghhgggggggggs.',
  '.ggggggghhggggs.',
  '.gggggghhhgggss.',
  '.ggggggghggggss.',
  '.sggggggggggsss.',
  '..sgggggggssss..',
  '...ssggsssssss..',
  '....sssssssss...',
  '......stus......',
  '.......tu.......',
  '.......tu.......',
  '......ttuu......',
];
const CONIFER: Drawing = [
  '.......hg.......',
  '......hggs......',
  '......hggs......',
  '.....hhgggs.....',
  '....hhggggss....',
  '.....hhgggs.....',
  '....hhggggss....',
  '...hhggggggss...',
  '....hhggggss....',
  '...hhggggggss...',
  '..hhggggggggss..',
  '...hhggggggss...',
  '..hhggggggggss..',
  '.hhgggggggggsss.',
  '..ssssssssssss..',
  '.......tu.......',
  '.......tu.......',
];
const BUSH: Drawing = [
  '....hhgg....',
  '..hhhgggg...',
  '.hhggggghgg.',
  'hhgggghhgggs',
  'ggghggggggss',
  'gggggggghgss',
  '.sggsggggss.',
  '..ssssssss..',
];
const BERRY = '#b3284e';
/** Where the berries hang. The more there are, the more of these are shown. */
const BERRIES = [
  [3, 2],
  [8, 4],
  [2, 5],
  [6, 3],
  [5, 6],
  [9, 2],
  [1, 3],
  [8, 6],
] as const;
const BOULDER: Drawing = [
  '....hhhhh.....',
  '..hhhhhggg....',
  '.hhhhggggggs..',
  '.hhgggggggss..',
  'hhggggggggsss.',
  'ggggggggsssss.',
  '.sssssssssss..',
];
/** What a fire leaves of a tree. */
const STUMP: Drawing = [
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
const COAL: Palette = { c: '#3a332f', d: '#544a43' };

/** They only differ in their shape. Their light stays the same, so that a fire never flashes. */
const FLAMES: readonly Drawing[] = [
  [
    '.....r......',
    '....rr......',
    '....ror..r..',
    '..r.roor.r..',
    '..rroooorr..',
    '.rroooyoorr.',
    '.rooyyyyoor.',
    '.rooyyyyyor.',
    '..rooyyyor..',
    '...rroorr...',
  ],
  [
    '......r.....',
    '......rr....',
    '..r..ror....',
    '..r.roor.r..',
    '..rroooorr..',
    '.rrooyooorr.',
    '.rooyyyyoor.',
    '.royyyyyoor.',
    '..royyyoor..',
    '...rroorr...',
  ],
];
const EMBERS: Palette = { r: '#d9481f', o: '#f08a28', y: '#fbd05a' };
const SMOKE: Drawing = ['..mmm...', '.mmmmmm.', 'mmmmmmmm', '.mmmmmm.', '...mm...'];
const ASH: Palette = { m: '#5d5a58' };

function paint(drawing: Drawing, palette: Palette, mirrored = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(...drawing.map((row) => row.length));
  canvas.height = drawing.length;
  const context = canvas.getContext('2d');
  drawing.forEach((row, y) => {
    row.split('').forEach((letter, x) => {
      const color = palette[letter];
      if (!context || color === undefined) return;
      context.fillStyle = color;
      context.fillRect(mirrored ? canvas.width - 1 - x : x, y, 1, 1);
    });
  });
  return canvas;
}

/** A part of the atlas. */
export interface Sprite {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Sprites {
  /** All drawings are on this one canvas. That makes it much faster to draw hundreds of them. */
  atlas: HTMLCanvasElement;
  animal: (species: Species, adult: boolean, pose: Pose, facing: 1 | -1) => Sprite;
  trees: readonly [Sprite, Sprite];
  rock: Sprite;
  burnt: Sprite;
  flames: readonly Sprite[];
  smoke: Sprite;
  /** From one without berries to one that is full of them. */
  bushes: readonly Sprite[];
  /** Below an animal, by its size. */
  shadow: (species: Species, adult: boolean) => Sprite;
}

const SHADOW: Palette = { s: 'rgb(35 50 35 / 0.24)' };
/** For an adult and for a young one. */
const SHADOW_WIDTHS: Record<Species, readonly [number, number]> = {
  rabbit: [9, 6],
  deer: [14, 9],
  fox: [13, 8],
  wolf: [15, 9],
};
const shadowOf = (width: number): Drawing => [
  `..${'s'.repeat(width - 4)}..`,
  's'.repeat(width),
  `..${'s'.repeat(width - 4)}..`,
];

/** Puts a drawing on its shadow, once and for all, because it never moves. */
function plant(drawing: Drawing, palette: Palette, width: number): HTMLCanvasElement {
  const sprite = paint(drawing, palette);
  const shadow = paint(shadowOf(width), SHADOW);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(sprite.width, width);
  canvas.height = sprite.height + 1;
  const context = canvas.getContext('2d');
  context?.drawImage(shadow, Math.floor((canvas.width - width) / 2), canvas.height - 3);
  context?.drawImage(sprite, Math.floor((canvas.width - sprite.width) / 2), 0);
  return canvas;
}

const ATLAS_SIZE = 256;

/** Puts drawings next to each other, row by row. */
function createAtlas() {
  const atlas = document.createElement('canvas');
  atlas.width = ATLAS_SIZE;
  atlas.height = ATLAS_SIZE;
  const context = atlas.getContext('2d');
  let [x, y, rowHeight] = [0, 0, 0];
  const add = (drawing: HTMLCanvasElement): Sprite => {
    const { width, height } = drawing;
    if (x + width > ATLAS_SIZE) [x, y, rowHeight] = [0, y + rowHeight + 1, 0];
    if (y + height > ATLAS_SIZE) throw new Error('The atlas is too small');
    context?.drawImage(drawing, x, y);
    const sprite = { x, y, width, height };
    x += width + 1;
    rowHeight = Math.max(rowHeight, height);
    return sprite;
  };
  return { atlas, add };
}

let shared: Sprites | undefined;
/** Painted once, when they are needed for the first time. */
export function getSprites(): Sprites {
  return (shared ??= createSprites());
}

/** Paints every drawing at its real size. */
function createSprites(): Sprites {
  const { atlas, add } = createAtlas();
  const paintAll = (poses: Poses, palette: Palette) =>
    Object.fromEntries(
      Object.entries(poses).map(([pose, drawing]) => [
        pose,
        { right: add(paint(drawing, palette)), left: add(paint(drawing, palette, true)) },
      ]),
    ) as Record<Pose, { left: Sprite; right: Sprite }>;
  const animals = forSpecies((species) => {
    const { palette, adult, young } = ANIMALS[species];
    return { adult: paintAll(adult, palette), young: paintAll(young, palette) };
  });
  const shadows = forSpecies((species) => ({
    adult: add(paint(shadowOf(SHADOW_WIDTHS[species][0]), SHADOW)),
    young: add(paint(shadowOf(SHADOW_WIDTHS[species][1]), SHADOW)),
  }));
  return {
    atlas,
    animal: (species, adult, pose, facing) =>
      animals[species][adult ? 'adult' : 'young'][pose][facing > 0 ? 'right' : 'left'],
    trees: [add(plant(BROADLEAF, LEAVES, 12)), add(plant(CONIFER, NEEDLES, 12))],
    rock: add(plant(BOULDER, STONE, 14)),
    burnt: add(plant(STUMP, COAL, 8)),
    flames: FLAMES.map((drawing) => add(paint(drawing, EMBERS))),
    smoke: add(paint(SMOKE, ASH)),
    bushes: Array.from({ length: PLANT_LEVELS }, (_, level) => {
      const bush = plant(BUSH, LEAVES, 12);
      const context = bush.getContext('2d');
      for (const [x, y] of BERRIES.slice(0, level * 2)) {
        if (!context) break;
        context.fillStyle = BERRY;
        context.fillRect(x, y, 1, 1);
      }
      return add(bush);
    }),
    shadow: (species, adult) => shadows[species][adult ? 'adult' : 'young'],
  };
}

/** Every drawing with its palette, for the tests. */
export const DRAWINGS: readonly { name: string; drawing: Drawing; palette: Palette }[] = [
  ...Object.entries(ANIMALS).flatMap(([species, { palette, ...ages }]) =>
    Object.entries(ages).flatMap(([age, poses]) =>
      Object.entries(poses).map(([pose, drawing]) => ({
        name: `${species} ${age} ${pose}`,
        drawing,
        palette,
      })),
    ),
  ),
  { name: 'broadleaf', drawing: BROADLEAF, palette: LEAVES },
  { name: 'conifer', drawing: CONIFER, palette: NEEDLES },
  { name: 'bush', drawing: BUSH, palette: LEAVES },
  { name: 'boulder', drawing: BOULDER, palette: STONE },
  { name: 'stump', drawing: STUMP, palette: COAL },
  ...FLAMES.map((drawing, index) => ({ name: `flame ${index}`, drawing, palette: EMBERS })),
  { name: 'smoke', drawing: SMOKE, palette: ASH },
];
