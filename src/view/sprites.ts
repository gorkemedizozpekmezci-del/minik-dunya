import { PLANT_LEVELS } from '../live/frame.ts';
import { GENES, SPECIES, forSpecies, type Genes, type Species } from '../sim/index.ts';
import { POSES, drawnAnimal, dressPoses, type Pose } from './animals.ts';
import type { Drawing, Palette } from './art.ts';
import { USUAL, coatIndex, furColors } from './coats.ts';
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

/** What stands on the ground, and the soft shadow right below it. */
export interface Plant extends Sprite {
  contact: Sprite;
}

export interface Plants {
  trees: Record<Broadleaf, Record<Leaves, Plant>>;
  /** Trees that have just come up. */
  seedlings: { broad: Record<Leaves, Plant>; conifer: Plant };
  conifers: Record<Conifer, Plant>;
  rocks: readonly Plant[];
  burnt: Plant;
  fallen: Plant;
  /** Each kind from one without berries to one that is full of them. */
  bushes: readonly (readonly Plant[])[];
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

/** Where something touches the ground, there is hardly any light, and a bit more around it. */
const SHADOW: Palette = { d: 'rgb(22 36 46 / 0.3)', s: 'rgb(22 36 46 / 0.15)' };
/** For an adult and for a young one. */
const SHADOW_WIDTHS: Record<Species, readonly [number, number]> = {
  rabbit: [7, 5],
  squirrel: [6, 5],
  deer: [17, 11],
  boar: [17, 9],
  fox: [12, 8],
  wolf: [18, 10],
  bear: [27, 14],
  songbird: [5, 5],
  hawk: [12, 8],
  owl: [9, 7],
  fish: [6, 5],
  duck: [9, 5],
  frog: [6, 5],
};
/** A flat ellipse. Its height is odd, so that there is a middle row. */
function shadowOf(width: number): Drawing {
  const half = Math.max(1, Math.round(width * 0.13));
  return Array.from({ length: half * 2 + 1 }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const reach = Math.hypot((x + 0.5) / (width / 2) - 1, (y - half) / (half + 0.5));
      return reach < 0.66 ? 'd' : reach <= 1 ? 's' : '.';
    }).join(''),
  );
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
      return isEmpty(x, y - 2) || 'ij'.includes(color) ? 'Y' : color;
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

/** Every graphics card with WebGL 2 can take pictures of this size. */
const [ATLAS_WIDTH, ATLAS_HEIGHT] = [2048, 2048];

/** The color as a number, in the order of the bytes of an image. */
function toPixel(color: string): number {
  const value = Number.parseInt(color.slice(1), 16);
  return ((255 << 24) | ((value & 255) << 16) | (value & 0xff00) | (value >> 16)) >>> 0;
}

/** A drawing as the codes of its letters. */
interface Cut {
  width: number;
  codes: Uint8Array;
}

/**
 * Puts drawings next to each other, on shelves. Animals come first and are written pixel by pixel:
 * there are thousands of them, because of their genes.
 */
function createAtlas() {
  const atlas = document.createElement('canvas');
  atlas.width = ATLAS_WIDTH;
  atlas.height = ATLAS_HEIGHT;
  const context = atlas.getContext('2d');
  const image = new ImageData(ATLAS_WIDTH, ATLAS_HEIGHT);
  const pixels = new Uint32Array(image.data.buffer);
  /** Rows of drawings that are about as tall as each other, so that little room is lost. */
  const shelves: { x: number; y: number; height: number }[] = [];
  let used = 0;
  const place = (width: number, height: number, sway: number): Sprite => {
    let best: (typeof shelves)[number] | undefined;
    for (const shelf of shelves) {
      const spare = shelf.height - height;
      if (spare < 0 || spare > 2 || shelf.x + width > ATLAS_WIDTH) continue;
      if (!best || shelf.height < best.height) best = shelf;
    }
    if (!best) {
      best = { x: 0, y: used, height };
      shelves.push(best);
      used += height + 1;
      if (used > ATLAS_HEIGHT) throw new Error('The atlas is too small');
    }
    const sprite = { x: best.x, y: best.y, width, height, sway, mirrored: false };
    best.x += width + 1;
    return sprite;
  };
  /** `colors` are the pixels for each letter, by its code. Nothing is where it is 0. */
  const write = ({ width, codes }: Cut, colors: Uint32Array) => {
    const sprite = place(width, codes.length / width, 0);
    for (let from = 0; from < codes.length; from += width) {
      const start = (sprite.y + from / width) * ATLAS_WIDTH + sprite.x;
      for (let column = 0; column < width; column++) {
        pixels[start + column] = colors[codes[from + column] ?? 0] ?? 0;
      }
    }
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

/** Milliseconds of work before the page gets a chance to do something else. */
const SLICE = 10;
let baking: Generator<undefined, Sprites> | undefined;
let shared: Sprites | undefined;
let ready: Promise<Sprites> | undefined;
const waiting = new Set<() => void>();

function bakeOn(): void {
  baking ??= bakeSprites();
  const { done, value } = baking.next();
  if (!done) return;
  shared = value;
  for (const tell of waiting) tell();
}

/** Lets the page draw and listen. A timer would be held back by the browser. */
const pause = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/** Paints all drawings, once and little by little, so that the page does not freeze. */
export function prepareSprites(): Promise<Sprites> {
  ready ??= (async () => {
    while (!hasSprites()) {
      const end = performance.now() + SLICE;
      while (!hasSprites() && performance.now() < end) bakeOn();
      await pause();
    }
    return getSprites();
  })();
  return ready;
}

export const hasSprites = (): boolean => shared !== undefined;
/** Tells when all drawings are ready. Gives back how to stop that. */
export function onSprites(tell: () => void): () => void {
  waiting.add(tell);
  return () => {
    waiting.delete(tell);
  };
}

/** All drawings. Whoever cannot wait for them gets them at once, but the page stands still. */
export function getSprites(): Sprites {
  while (!shared) bakeOn();
  return shared;
}

/** Paints every drawing at its real size. Stops now and then, to go on later. */
function* bakeSprites(): Generator<undefined, Sprites> {
  const { atlas, write, finish, add } = createAtlas();
  function* dress(species: Species, adult: boolean): Generator<undefined, Pictures[]> {
    const all: Pictures[] = [];
    const palettes = Array.from({ length: GENES.shade }, (_, shade) => {
      const colors = furColors(species, drawnAnimal(species).palette, shade);
      const pixels = new Uint32Array(128);
      for (const [letter, color] of Object.entries(colors)) {
        pixels[letter.charCodeAt(0)] = toPixel(color);
      }
      return pixels;
    });
    for (let pattern = 0; pattern < GENES.pattern; pattern++) {
      // The young all have the same size.
      for (let build = 0; build < (adult ? GENES.build : 1); build++) {
        const poses = dressPoses(species, adult, pattern, build);
        // Some pictures are there more than once.
        const cuts = new Map<string, Cut>();
        const keys = POSES.map((pose) =>
          poses[pose].map((drawing) => {
            const key = drawing.join('');
            const width = drawing[0]?.length ?? 1;
            const codes = Uint8Array.from(key, (letter) => letter.charCodeAt(0));
            const name = `${width} ${key}`;
            if (!cuts.has(name)) cuts.set(name, { width, codes });
            return name;
          }),
        );
        palettes.forEach((colors, shade) => {
          const sprites = new Map(
            Array.from(cuts, ([name, cut]) => {
              const right = write(cut, colors);
              return [name, { right, left: { ...right, mirrored: true } }];
            }),
          );
          const pictures = Object.fromEntries(
            POSES.map((pose, index) => [pose, keys[index]?.map((name) => sprites.get(name))]),
          ) as Pictures;
          const builds = adult ? [build] : Array.from({ length: GENES.build }, (_, each) => each);
          for (const each of builds) all[coatIndex({ shade, pattern, build: each })] = pictures;
        });
        yield;
      }
    }
    return all;
  }
  const animals = {} as Record<Species, Record<'adult' | 'young', Pictures[]>>;
  for (const species of SPECIES) {
    animals[species] = {
      adult: yield* dress(species, true),
      young: yield* dress(species, false),
    };
  }
  finish();
  yield;
  const shadows = forSpecies((species) => ({
    adult: add(paint(shadowOf(SHADOW_WIDTHS[species][0]), SHADOW)),
    young: add(paint(shadowOf(SHADOW_WIDTHS[species][1]), SHADOW)),
  }));
  const contacts = new Map<number, Sprite>();
  const contactOf = (width: number): Sprite => {
    const known = contacts.get(width);
    if (known) return known;
    const contact = add(paint(shadowOf(width), SHADOW));
    contacts.set(width, contact);
    return contact;
  };
  const plants = (snowy: boolean): Plants => {
    const put = (drawing: Drawing, palette: Palette) =>
      snowy ? paint(putSnow(drawing), { ...palette, ...SNOW }) : paint(drawing, palette);
    const plant = (picture: HTMLCanvasElement, width: number, sway = 0): Plant => ({
      ...add(picture, sway),
      contact: contactOf(width),
    });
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
          const picture = put(isBare ? bare : full, palettes[leaves]);
          return [leaves, plant(picture, width, isBare ? 1 : 3)];
        }),
      ) as Record<Leaves, Plant>;
    };
    const seedling = (light: boolean) => {
      const palettes = palettesOf(light);
      const { bare, ...full } = palettes;
      const sprites = Object.fromEntries(
        Object.entries(full).map(([leaves, palette]) => [
          leaves,
          plant(put(SEEDLINGS.broad, palette), 7, 1),
        ]),
      ) as Record<Exclude<Leaves, 'bare'>, Plant>;
      // Only a twig is left in winter.
      const twig = SEEDLINGS.broad.map((row) => row.replace(/[ijhgsv]/g, '.'));
      return { ...sprites, bare: plant(put(twig, bare), 5, 1) };
    };
    const { oak, linden, birch } = BROADLEAVES;
    const conifer = ({ drawing, palette, width }: (typeof CONIFERS)[Conifer]) =>
      plant(put(drawing, palette), width, 2);
    const { spruce, fir, pine } = CONIFERS;
    return {
      trees: { oak: tree(oak), linden: tree(linden), birch: tree(birch) },
      seedlings: {
        broad: seedling(false),
        conifer: plant(put(SEEDLINGS.conifer, NEEDLES), 7, 1),
      },
      conifers: { spruce: conifer(spruce), fir: conifer(fir), pine: conifer(pine) },
      rocks: ROCKS.map(({ drawing, width }) => plant(put(drawing, STONE), width)),
      burnt: plant(put(STUMP, COAL), 8),
      fallen: plant(put(LOG, BARK), 18),
      bushes: BUSHES.map(({ drawing, palette, berry, berries }) =>
        Array.from({ length: PLANT_LEVELS }, (_, level) => {
          const bush = put(drawing, palette);
          const context = bush.getContext('2d');
          for (const [x, y] of berries.slice(0, level * 2)) {
            if (!context) break;
            context.fillStyle = berry;
            context.fillRect(x, y, 1, 1);
          }
          return plant(bush, 12, 1);
        }),
      ),
    };
  };
  const plain = plants(false);
  yield;
  const snowy = plants(true);
  yield;
  return {
    atlas,
    animal: (who, pose, facing, picture = 0) => {
      const coats = animals[who.species][who.adult ? 'adult' : 'young'];
      const pictures = (coats[coatIndex(who)] as Pictures)[pose];
      const { left, right } = pictures[picture % pictures.length] as (typeof pictures)[number];
      return facing > 0 ? right : left;
    },
    plants: { plain, snowy },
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
export const listDrawings = (): { name: string; drawing: Drawing; palette: Palette }[] => [
  ...SPECIES.map((species) => ({ species, ...drawnAnimal(species) })).flatMap(
    ({ species, palette, ...ages }) =>
      Object.entries(ages).flatMap(([age, poses]) =>
        POSES.flatMap((pose) =>
          poses[pose].map(({ drawing }, picture) => ({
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
