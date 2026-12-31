import { PLANT_LEVELS } from '../live/frame.ts';
import { GENES, forSpecies, type Genes, type Species } from '../sim/index.ts';
import { ANIMALS, POSES, dressPoses, type Pose } from './animals.ts';
import type { Drawing, Palette } from './art.ts';
import { USUAL, coatIndex, eachCoat, furColors } from './coats.ts';
import { LEAVES as LEAF_COLORS, type Leaves } from './dress.ts';
import {
  BIRCH_LEAVES,
  BROADLEAVES,
  BUSHES,
  BARK,
  COAL,
  CONIFERS,
  GOLDEN,
  LEAVES,
  RED,
  NEEDLES,
  ROCKS,
  SEEDLINGS,
  STONE,
  LOG,
  STUMP,
  type Broadleaf,
  type Conifer,
} from './plants.ts';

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

function paint(drawing: Drawing, palette: Palette): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(...drawing.map((row) => row.length));
  canvas.height = drawing.length;
  const context = canvas.getContext('2d');
  drawing.forEach((row, y) => {
    row.split('').forEach((letter, x) => {
      const color = palette[letter];
      if (!context || color === undefined) return;
      context.fillStyle = color;
      context.fillRect(x, y, 1, 1);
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
  /** How far the wind moves its top: from 0, which is not at all, to 3. */
  sway: number;
  /** Whether left and right change places. */
  mirrored: boolean;
}

export interface Plants {
  trees: Record<Broadleaf, Record<Leaves, Sprite>>;
  /** Trees that have just come up. */
  seedlings: { broad: Record<Leaves, Sprite>; conifer: Sprite };
  conifers: Record<Conifer, Sprite>;
  rocks: readonly Sprite[];
  burnt: Sprite;
  fallen: Sprite;
  /** Each kind from one without berries to one that is full of them. */
  bushes: readonly (readonly Sprite[])[];
}

/** All that makes a difference for how an animal looks. */
export interface Dressed extends Readonly<Genes> {
  species: Species;
  adult: boolean;
}
/** An adult as most of them are. */
export const typical = (species: Species): Dressed => ({ species, adult: true, ...USUAL });

export interface Sprites {
  /** All drawings are on this one canvas. That makes it much faster to draw hundreds of them. */
  atlas: HTMLCanvasElement;
  animal: (
    who: Dressed,
    pose: Pose,
    facing: 1 | -1,
    /** One of the pictures of the pose. */
    picture?: number,
  ) => Sprite;
  /** What stands on the ground, also with snow on it. */
  plants: Record<'plain' | 'snowy', Plants>;
  flames: readonly Sprite[];
  smoke: Sprite;
  /** The slices of a tornado, from its foot upwards. */
  funnel: readonly Sprite[];
  /** The light of a bolt, and the bolt itself. */
  light: Sprite;
  bolt: Sprite;
  /** All white, for boxes of any color up to its size. */
  white: Sprite;
  /** Below an animal, by its size. */
  shadow: (species: Species, adult: boolean) => Sprite;
}

const SHADOW: Palette = { s: 'rgb(35 50 35 / 0.24)' };
/** For an adult and for a young one. */
const SHADOW_WIDTHS: Record<Species, readonly [number, number]> = {
  rabbit: [9, 6],
  squirrel: [8, 5],
  deer: [14, 9],
  boar: [15, 8],
  fox: [13, 8],
  wolf: [15, 9],
  bear: [19, 11],
  songbird: [6, 5],
  hawk: [11, 7],
  owl: [10, 6],
  fish: [7, 5],
  duck: [11, 6],
  frog: [8, 5],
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

/** Snow, and its edge, which stands out from a white ground. */
const SNOW: Palette = { Y: '#f8fbfd', Z: '#a9bfd0' };
/** Puts snow on all that can be seen from above. */
function putSnow(drawing: Drawing): Drawing {
  const isEmpty = (x: number, y: number) => (drawing[y]?.[x] ?? '.') === '.';
  return drawing.map((row, y) =>
    Array.from(row, (color, x) => {
      if (color === '.') return color;
      if (isEmpty(x, y - 1)) return 'Z';
      // Light parts are on top.
      return isEmpty(x, y - 2) || color === 'j' ? 'Y' : color;
    }).join(''),
  );
}

/** How wide a tornado is, from its foot upwards. */
const SLICES = [9, 10, 12, 14, 17, 20, 24, 29, 35, 42, 50] as const;

/** A flat ellipse, lighter on the left and with a darker edge. */
function paintSlice(width: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const height = Math.max(8, Math.round(width * 0.42));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  for (let y = 0; context && y < height; y++) {
    const half = Math.round((width / 2) * Math.sqrt(1 - ((y + 0.5) / (height / 2) - 1) ** 2));
    const left = Math.floor(width / 2) - half;
    for (const [color, start, end] of [
      ['#7d776d', 0, 1],
      ['#aba599', 0.06, 0.94],
      ['#c6c0b3', 0.14, 0.5],
    ] as const) {
      const from = left + Math.round(half * 2 * start);
      context.fillStyle = color;
      context.fillRect(from, y, left + Math.round(half * 2 * end) - from, 1);
    }
  }
  return canvas;
}

/** A soft light without any edge. */
function paintLight(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const light = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, 'rgb(255 244 205 / 0.85)');
  light.addColorStop(0.45, 'rgb(255 240 200 / 0.3)');
  light.addColorStop(1, 'rgb(255 240 200 / 0)');
  context.translate(width / 2, height / 2);
  context.scale(width / 2, height / 2);
  context.fillStyle = light;
  context.fillRect(-1, -1, 2, 2);
  return canvas;
}

/** It comes down in some bends, and has one branch. */
function paintBolt(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const bends = [19, 14, 18, 10, 15, 9, 13] as const;
  const part = (height - 1) / (bends.length - 1);
  const line = (from: number, to: number, start: number, end: number, thick: number) => {
    for (let y = Math.round(start); y <= end; y++) {
      const x = Math.round(from + ((to - from) * (y - start)) / (end - start));
      context.fillStyle = '#ffe9a3';
      context.fillRect(x - 1, y, thick + 1, 1);
      context.fillStyle = '#fffdf2';
      context.fillRect(x, y, thick - 1, 1);
    }
  };
  line(18, 24, part * 2, part * 3.4, 1);
  bends.slice(1).forEach((to, index) => {
    line(bends[index] ?? to, to, index * part, (index + 1) * part, 2);
  });
  return canvas;
}

/** Every phone can take pictures of this size. */
const [ATLAS_WIDTH, ATLAS_HEIGHT] = [1024, 2048];

/** The color as a number, in the order of the bytes of an image. */
function toPixel(color: string): number {
  const value = Number.parseInt(color.slice(1), 16);
  return ((255 << 24) | ((value & 255) << 16) | (value & 0xff00) | (value >> 16)) >>> 0;
}

/**
 * Puts drawings next to each other, row by row. Animals come first and are written pixel by pixel:
 * there are thousands of them, because of their genes.
 */
function createAtlas() {
  const atlas = document.createElement('canvas');
  atlas.width = ATLAS_WIDTH;
  atlas.height = ATLAS_HEIGHT;
  const context = atlas.getContext('2d');
  const image = new ImageData(ATLAS_WIDTH, ATLAS_HEIGHT);
  const pixels = new Uint32Array(image.data.buffer);
  let [x, y, rowHeight] = [0, 0, 0];
  const place = (width: number, height: number, sway: number): Sprite => {
    if (x + width > ATLAS_WIDTH) [x, y, rowHeight] = [0, y + rowHeight + 1, 0];
    if (y + height > ATLAS_HEIGHT) throw new Error('The atlas is too small');
    const sprite = { x, y, width, height, sway, mirrored: false };
    x += width + 1;
    rowHeight = Math.max(rowHeight, height);
    return sprite;
  };
  /** `colors` are the pixels for each letter, by its code. Nothing is where it is 0. */
  const write = (drawing: Drawing, colors: Uint32Array) => {
    const sprite = place(drawing[0]?.length ?? 0, drawing.length, 0);
    const { width } = sprite;
    drawing.forEach((row, line) => {
      const start = (sprite.y + line) * ATLAS_WIDTH + sprite.x;
      for (let column = 0; column < width; column++) {
        pixels[start + column] = colors[row.charCodeAt(column)] ?? 0;
      }
    });
    return sprite;
  };
  /** To be called after the last animal. */
  const finish = () => context?.putImageData(image, 0, 0);
  const add = (drawing: HTMLCanvasElement, sway = 0): Sprite => {
    const sprite = place(drawing.width, drawing.height, sway);
    context?.drawImage(drawing, sprite.x, sprite.y);
    return sprite;
  };
  return { atlas, write, finish, add };
}

type Pictures = Record<Pose, { left: Sprite; right: Sprite }[]>;

let mirror: HTMLCanvasElement | undefined;
/** The atlas as in a mirror, for a canvas that cannot turn a sprite around while it draws. */
export function getMirror(): HTMLCanvasElement {
  if (mirror) return mirror;
  const { atlas } = getSprites();
  mirror = document.createElement('canvas');
  mirror.width = atlas.width;
  mirror.height = atlas.height;
  const context = mirror.getContext('2d');
  context?.scale(-1, 1);
  context?.drawImage(atlas, -atlas.width, 0);
  return mirror;
}

let shared: Sprites | undefined;
/** Painted once, when they are needed for the first time. */
export function getSprites(): Sprites {
  return (shared ??= createSprites());
}

/** Paints every drawing at its real size. */
function createSprites(): Sprites {
  const { atlas, write, finish, add } = createAtlas();
  const dress = (species: Species, adult: boolean): Pictures[] => {
    const all: Pictures[] = [];
    const palettes = Array.from({ length: GENES.shade }, (_, shade) => {
      const colors = furColors(species, ANIMALS[species].palette, shade);
      const pixels = new Uint32Array(128);
      for (const [letter, color] of Object.entries(colors)) {
        pixels[letter.charCodeAt(0)] = toPixel(color);
      }
      return pixels;
    });
    // They are the same in every shade.
    const drawings = new Map<string, ReturnType<typeof dressPoses>>();
    eachCoat(({ shade, pattern, build }, index) => {
      // The young all have the same size.
      const same = adult ? undefined : all[coatIndex({ shade, pattern, build: 0 })];
      if (same) {
        all[index] = same;
        return;
      }
      const colors = palettes[shade] as Uint32Array;
      const cut = `${pattern} ${build}`;
      const poses = drawings.get(cut) ?? dressPoses(species, adult, pattern, build);
      drawings.set(cut, poses);
      // Some pictures are there more than once.
      const known = new Map<string, { left: Sprite; right: Sprite }>();
      all[index] = Object.fromEntries(
        POSES.map((pose) => [
          pose,
          poses[pose].map((drawing) => {
            const key = drawing.join();
            const before = known.get(key);
            if (before) return before;
            const right = write(drawing, colors);
            const sprites = { right, left: { ...right, mirrored: true } };
            known.set(key, sprites);
            return sprites;
          }),
        ]),
      ) as Pictures;
    });
    return all;
  };
  const animals = forSpecies((species) => ({
    adult: dress(species, true),
    young: dress(species, false),
  }));
  finish();
  const shadows = forSpecies((species) => ({
    adult: add(paint(shadowOf(SHADOW_WIDTHS[species][0]), SHADOW)),
    young: add(paint(shadowOf(SHADOW_WIDTHS[species][1]), SHADOW)),
  }));
  const plants = (snowy: boolean): Plants => {
    const put = (drawing: Drawing, palette: Palette, width: number) =>
      snowy
        ? plant(putSnow(drawing), { ...palette, ...SNOW }, width)
        : plant(drawing, palette, width);
    const palettesOf = (light: boolean): Record<Leaves, Palette> => ({
      green: light ? BIRCH_LEAVES : LEAVES,
      golden: GOLDEN,
      red: light ? GOLDEN : RED,
      bare: LEAVES,
    });
    const tree = ({ full, bare, width, light }: (typeof BROADLEAVES)[Broadleaf]) => {
      const palettes = palettesOf(light);
      return Object.fromEntries(
        LEAF_COLORS.map((leaves) => {
          const isBare = leaves === 'bare';
          return [leaves, add(put(isBare ? bare : full, palettes[leaves], width), isBare ? 1 : 3)];
        }),
      ) as Record<Leaves, Sprite>;
    };
    const seedling = (light: boolean) => {
      const palettes = palettesOf(light);
      const { bare, ...full } = palettes;
      const sprites = Object.fromEntries(
        Object.entries(full).map(([leaves, palette]) => [
          leaves,
          add(put(SEEDLINGS.broad, palette, 6), 1),
        ]),
      ) as Record<Exclude<Leaves, 'bare'>, Sprite>;
      // Only a twig is left in winter.
      const twig = SEEDLINGS.broad.map((row) => row.replace(/[jhgsv]/g, '.'));
      return { ...sprites, bare: add(put(twig, bare, 6), 1) };
    };
    const { oak, linden, birch } = BROADLEAVES;
    const conifer = ({ drawing, palette, width }: (typeof CONIFERS)[Conifer]) =>
      add(put(drawing, palette, width), 2);
    const { spruce, fir, pine } = CONIFERS;
    return {
      trees: { oak: tree(oak), linden: tree(linden), birch: tree(birch) },
      seedlings: {
        broad: seedling(false),
        conifer: add(put(SEEDLINGS.conifer, NEEDLES, 6), 1),
      },
      conifers: { spruce: conifer(spruce), fir: conifer(fir), pine: conifer(pine) },
      rocks: ROCKS.map(({ drawing, width }) => add(put(drawing, STONE, width))),
      burnt: add(put(STUMP, COAL, 8)),
      fallen: add(put(LOG, BARK, 16)),
      bushes: BUSHES.map(({ drawing, palette, berry, berries }) =>
        Array.from({ length: PLANT_LEVELS }, (_, level) => {
          const bush = put(drawing, palette, 12);
          const context = bush.getContext('2d');
          for (const [x, y] of berries.slice(0, level * 2)) {
            if (!context) break;
            context.fillStyle = berry;
            context.fillRect(x, y, 1, 1);
          }
          return add(bush, 1);
        }),
      ),
    };
  };
  return {
    atlas,
    animal: (who, pose, facing, picture = 0) => {
      const coats = animals[who.species][who.adult ? 'adult' : 'young'];
      const pictures = (coats[coatIndex(who)] as Pictures)[pose];
      const { left, right } = pictures[picture % pictures.length] as (typeof pictures)[number];
      return facing > 0 ? right : left;
    },
    plants: { plain: plants(false), snowy: plants(true) },
    flames: FLAMES.map((drawing) => add(paint(drawing, EMBERS))),
    smoke: add(paint(SMOKE, ASH)),
    funnel: SLICES.map((width) => add(paintSlice(width))),
    light: add(paintLight(112, 72)),
    bolt: add(paintBolt(26, 72)),
    white: add(paint(Array<string>(8).fill('w'.repeat(8)), { w: '#ffffff' })),
    shadow: (species, adult) => shadows[species][adult ? 'adult' : 'young'],
  };
}

/** Every drawing with its palette, for the tests. */
export const DRAWINGS: readonly { name: string; drawing: Drawing; palette: Palette }[] = [
  ...Object.entries(ANIMALS).flatMap(([species, { palette, ...ages }]) =>
    Object.entries(ages).flatMap(([age, poses]) =>
      POSES.flatMap((pose) =>
        poses[pose].map((drawing, picture) => ({
          name: `${species} ${age} ${pose} ${String(picture)}`,
          drawing,
          palette,
        })),
      ),
    ),
  ),
  ...Object.entries(BROADLEAVES).flatMap(([name, { full, bare }]) => [
    { name: `tree ${name}`, drawing: full, palette: LEAVES },
    { name: `bare tree ${name}`, drawing: bare, palette: LEAVES },
  ]),
  ...Object.entries(CONIFERS).map(([name, { drawing, palette }]) => ({
    name: `tree ${name}`,
    drawing,
    palette,
  })),
  ...BUSHES.map(({ drawing, palette }, index) => ({
    name: `bush ${String(index)}`,
    drawing,
    palette,
  })),
  ...ROCKS.map(({ drawing }, index) => ({
    name: `rock ${String(index)}`,
    drawing,
    palette: STONE,
  })),
  { name: 'seedling', drawing: SEEDLINGS.broad, palette: LEAVES },
  { name: 'seedling conifer', drawing: SEEDLINGS.conifer, palette: NEEDLES },
  { name: 'stump', drawing: STUMP, palette: COAL },
  { name: 'log', drawing: LOG, palette: BARK },
  ...FLAMES.map((drawing, index) => ({ name: `flame ${index}`, drawing, palette: EMBERS })),
  { name: 'smoke', drawing: SMOKE, palette: ASH },
];
