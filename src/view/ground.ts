import { Terrain, isReed } from '../sim/index.ts';
import { CELL, type Size } from './camera.ts';
import { isSnowy } from './dress.ts';

/** From bare earth to thick grass. */
const MEADOW = ['#c4b06a', '#aab05f', '#8fac56', '#84a852', '#7ba34f'] as const;
const BLADES = ['#a89653', '#92994e', '#7a9848', '#6f9445', '#638d40'] as const;

/** All that is not grass, by its name. */
const OTHERS = {
  /** From the shore to the middle of a lake. */
  water: '#4f9fcd',
  lower: '#4190c2',
  deep: '#367fb3',
  deepest: '#2d6fa3',
  /** From the shore outwards. */
  foam: '#d3ebf3',
  surf: '#93cbe3',
  shallow: '#67b2d6',
  sand: '#e8d6a5',
  grain: '#d3bf88',
  shell: '#fdf3e3',
  pebble: '#b5a88d',
  /** Where a fire was, until something grows there. */
  charred: '#7d6d58',
  soot: '#5f5245',
  ice: '#a9d2e6',
  crack: '#dcedf5',
  snow: '#eef3f6',
  drift: '#d3dfe8',
  reed: '#6d8b3d',
  cattail: '#7a4f2c',
  pad: '#5c9f5b',
  lily: '#f6d5e2',
  /** Flowers. */
  petal: '#fbf6ea',
  pink: '#f0c9d8',
  blue: '#93a4e6',
  pollen: '#e5b13f',
  /** What lies below trees in autumn. */
  cap: '#c04a30',
  stem: '#efe3cc',
  litter: '#cf8a35',
  /** Below a flood, and the eddies in it. */
  flood: '#7a9da0',
  eddy: '#9fbcb8',
  /** Where a quake has opened the ground: the depth and the edge of it. */
  fissure: '#4a3828',
  ledge: '#a08a5e',
} as const;
type Name = keyof typeof OTHERS;

/**
 * The colors of the ground. What is painted are their numbers, so that a whole map can change its
 * colors at once. The tips of the blades have numbers of their own, because the wind moves them.
 */
export const INKS: readonly string[] = [...MEADOW, ...BLADES, ...BLADES, ...Object.values(OTHERS)];
const GRASS = 0;
const BLADE = MEADOW.length;
export const TIP = BLADE + BLADES.length;
const names = Object.keys(OTHERS) as Name[];
export const inkOf = (name: Name) => TIP + BLADES.length + names.indexOf(name);

/** The first one of four, from the shore on. */
export const WATER = inkOf('water');
/** The first one of three. They come right after the water. */
export const FOAM = inkOf('foam');
export const [ICE, SNOW] = [inkOf('ice'), inkOf('snow')];
const [SAND, GRAIN, SHELL, PEBBLE] = [
  inkOf('sand'),
  inkOf('grain'),
  inkOf('shell'),
  inkOf('pebble'),
];
const [CHARRED, SOOT, CRACK, DRIFT] = [
  inkOf('charred'),
  inkOf('soot'),
  inkOf('crack'),
  inkOf('drift'),
];
const [REED, CATTAIL, PAD, LILY] = [inkOf('reed'), inkOf('cattail'), inkOf('pad'), inkOf('lily')];
const [FLOODED, EDDY, FISSURE, LEDGE] = [
  inkOf('flood'),
  inkOf('eddy'),
  inkOf('fissure'),
  inkOf('ledge'),
];
const FLOWERS = [inkOf('petal'), inkOf('petal'), inkOf('pink'), inkOf('blue')] as const;
const [POLLEN, CAP, STEM, LITTER] = [inkOf('pollen'), inkOf('cap'), inkOf('stem'), inkOf('litter')];

/** Places around a pixel, by how far away they are. */
const RINGS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ],
  [
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ],
  [
    [3, 0],
    [-3, 0],
    [0, 3],
    [0, -3],
    [2, 1],
    [2, -1],
    [-2, 1],
    [-2, -1],
    [1, 2],
    [1, -2],
    [-1, 2],
    [-1, -2],
  ],
];

/** The color of each kind of terrain from high above. */
export const TERRAIN_COLORS: Readonly<Record<number, string>> = {
  [Terrain.meadow]: '#84a852',
  [Terrain.water]: '#4190c2',
  [Terrain.sand]: '#e8d6a5',
  [Terrain.rock]: '#a5a298',
  [Terrain.tree]: '#3f7a48',
  [Terrain.bush]: '#5f9a55',
  [Terrain.burnt]: '#6b5f50',
  [Terrain.fallen]: '#8a7350',
};

/** So many parts of a cell are there, for the depth of the water. */
const DEPTH = 10;
/** From these depths on, the water has the next tone. */
const TONES = [16, 29, 44] as const;
const DEEPEST = 60;

/** How far each cell is from the next one with land. All that is no water is 0. */
function depthsOf({ width, height }: Size, terrain: Uint8Array): Uint8Array {
  const depths = Uint8Array.from(terrain, (kind) => (kind === Terrain.water ? DEEPEST : 0));
  const visit = (x: number, y: number, way: 1 | -1) => {
    const at = y * width + x;
    let depth = depths[at] ?? 0;
    if (depth === 0) return;
    // The neighbors that were visited before. Lakes go on beyond the map.
    for (const [dx, dy, far] of [
      [-way, 0, DEPTH],
      [0, -way, DEPTH],
      [-way, -way, DEPTH * 1.4],
      [way, -way, DEPTH * 1.4],
    ] as const) {
      const [column, line] = [x + dx, y + dy];
      if (column < 0 || line < 0 || column >= width || line >= height) continue;
      depth = Math.min(depth, (depths[line * width + column] ?? 0) + far);
    }
    depths[at] = depth;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) visit(x, y, 1);
  for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) visit(x, y, -1);
  return depths;
}

/** Cells along each side of a part. */
export const CHUNK = 12;

/** Always the same number for a cell, so that the ground looks the same after a new painting. */
const speckle = (at: number, which: number) =>
  Math.imul((at + 1) * 31 + which * 7919, 0x9e37_79b1) >>> 20;

/** How far up or down a crack is from the middle of its cell, for each of its pixels. */
const CRACK_WAYS = [
  [0, 0, -1, -2, -2, -3, -2, -1, 0, 0, 1, 2, 2, 1, 1, 0],
  [0, 1, 2, 2, 3, 2, 1, 0, -1, -2, -2, -1, -2, -1, 0, 0],
  [0, -1, -1, -2, -1, 0, 1, 1, 2, 3, 3, 2, 1, 1, 0, 0],
] as const;

/** How high the ground is where two kinds of it meet: the higher one gets round corners. */
const layer = (kind: number) => (kind === Terrain.water ? 0 : kind === Terrain.sand ? 1 : 2);

/**
 * So many cells are painted again for an image, all of them in as few parts as possible. The others
 * wait: grass is not in a hurry.
 */
const CELLS_PER_IMAGE = 48;
/** What a user or a fire has changed shows up sooner. */
const URGENT_PER_IMAGE = 40;

/** So many parts get new colors for an image. */
const PARTS_PER_IMAGE = 4;

/** These are used again for every painting. */
const CELL_INKS = new Uint8Array(CELL * CELL);
const PART_INKS = new Uint8Array((CHUNK * CELL) ** 2);

interface Part {
  painted: boolean;
  /** Whether it still has the colors from before. */
  faded: boolean;
  /** The cells that look different now. */
  stale: Set<number>;
  urgent: Set<number>;
}

/** Takes over a piece of the ground: a rectangle of cells, as the numbers of its colors. */
export type PutGround = (
  x: number,
  y: number,
  width: number,
  height: number,
  inks: Uint8Array,
) => void;

/** The cells from the first to before the last one. */
export interface Bounds {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * The ground of the whole map, painted in parts. A part is painted when it is on the screen for the
 * first time, and after that only the cells that have changed.
 */
export class Ground {
  private readonly parts: readonly Part[];
  private readonly columns: number;
  private readonly charred = new Set<number>();
  /** Where flowers have come up after boars were there. */
  private readonly blooming = new Set<number>();
  private readonly flooded = new Set<number>();
  /** How deep the cracks of a cell are, from 1 to 3. */
  private readonly cracks = new Map<number, number>();
  /** How far each cell of water is from the land, in parts of a cell. */
  private readonly depths: Uint8Array;
  /** Whether land has become water, or the other way around. */
  private moved = false;
  /** Where grass is painted next, so that every part gets its turn. */
  private turn = 0;
  /** Whether something is left for the next image. Then it is drawn, also in a pause. */
  waiting = false;

  constructor(
    private readonly map: Size,
    private readonly terrain: Uint8Array,
    private readonly levels: Uint8Array,
    /** See `Wardrobe`. */
    private readonly dresses: Uint8Array,
  ) {
    this.depths = depthsOf(map, terrain);
    this.columns = Math.ceil(map.width / CHUNK);
    this.parts = Array.from({ length: this.columns * Math.ceil(map.height / CHUNK) }, () => ({
      painted: false,
      faded: false,
      stale: new Set(),
      urgent: new Set(),
    }));
  }

  /** Paints all of it again, for someone who has nothing yet. */
  forget(): void {
    for (const part of this.parts) {
      part.painted = false;
      part.stale.clear();
      part.urgent.clear();
    }
  }

  /** Puts all of it again, part by part, for someone who only knows the colors from before. */
  recolor(): void {
    for (const part of this.parts) part.faded = part.painted;
  }

  /** To be called after a cell has changed. */
  update(at: number, newKind: boolean): void {
    if (newKind || this.levels[at] !== 0) this.charred.delete(at);
    if (newKind) this.moved = true;
    // Ice carries animals, so it has to be seen soon.
    this.refresh(at, newKind || this.terrain[at] === Terrain.water);
  }

  /** To be called after snow has come or gone. */
  dress(at: number): void {
    this.refresh(at, false);
  }

  /** Shows that a cell has burnt down. */
  char(at: number): void {
    this.charred.add(at);
    this.refresh(at, true);
  }

  /** Lets flowers come and go. */
  bloom(at: number, flowers: boolean): void {
    if (flowers === this.blooming.has(at)) return;
    if (flowers) this.blooming.add(at);
    else this.blooming.delete(at);
    this.refresh(at, false);
  }

  /** Lets a flood come and go. It carries nobody, so it has to be seen soon. */
  flood(at: number, wet: boolean): void {
    if (wet === this.flooded.has(at)) return;
    if (wet) this.flooded.add(at);
    else this.flooded.delete(at);
    this.refresh(at, true);
  }

  /** Opens and closes the ground. */
  crack(at: number, depth: number): void {
    const before = this.cracks.get(at) ?? 0;
    if (depth === before) return;
    if (depth > 0) this.cracks.set(at, depth);
    else this.cracks.delete(at);
    this.refresh(at, depth > before);
  }

  /** How high the ground of a cell is now. Nobody sees what is below a flood. */
  private heightOf(at: number): number {
    return this.flooded.has(at) ? 0 : layer(this.terrain[at] ?? 0);
  }

  /** Those of neighbors meet. All others end in a point, and they close from there. */
  private paintCrack(
    at: number,
    depth: number,
    dot: (ink: number, x: number, y: number, width: number, height: number) => void,
  ): void {
    const { width } = this.map;
    const x = at % width;
    const opensLeft = x > 0 && this.cracks.has(at - 1);
    const opensRight = x < width - 1 && this.cracks.has(at + 1);
    const way = CRACK_WAYS[speckle(at, 130) % CRACK_WAYS.length] ?? CRACK_WAYS[0];
    const [start, end] = [opensLeft ? 0 : 5 - depth, opensRight ? CELL : CELL - 5 + depth];
    way.forEach((shift, px) => {
      if (px < start || px >= end) return;
      const tip = Math.min(opensLeft ? 9 : px - start, opensRight ? 9 : end - 1 - px);
      const deep = Math.min(depth, 1 + Math.floor(tip / 2));
      dot(FISSURE, px, 7 + shift, 1, deep);
      if (deep > 1) dot(LEDGE, px, 7 + shift + deep, 1, 1);
    });
    if (depth < 2) return;
    // One that branches off.
    const [bx, up] = [5 + (speckle(at, 131) % 6), speckle(at, 132) % 2 === 0];
    for (let step = 1; step < 5; step++) {
      dot(FISSURE, bx + step, 7 + (way[bx] ?? 0) + (up ? -step : step + 1), 1, 1);
    }
  }

  private refresh(at: number, urgent: boolean): void {
    const { width, height } = this.map;
    const x = at % width;
    const y = Math.floor(at / width);
    this.markStale(x, y, urgent);
    // The neighbors blend into this cell.
    if (x > 0) this.markStale(x - 1, y, urgent);
    if (x < width - 1) this.markStale(x + 1, y, urgent);
    if (y > 0) this.markStale(x, y - 1, urgent);
    if (y < height - 1) this.markStale(x, y + 1, urgent);
    if (!urgent) return;
    // The foam of the shore also goes around corners.
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const [nextX, nextY] = [x + dx, y + dy];
      if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) continue;
      this.markStale(nextX, nextY, true);
    }
  }

  private markStale(x: number, y: number, urgent: boolean): void {
    const part = this.parts[Math.floor(y / CHUNK) * this.columns + Math.floor(x / CHUNK)];
    if (part?.painted) (urgent ? part.urgent : part.stale).add(y * this.map.width + x);
  }

  /** Paints what is missing in a part of the map. */
  paint({ x0, x1, y0, y1 }: Bounds, put: PutGround): void {
    this.waiting = false;
    if (this.moved) this.measure();
    const seen: Part[] = [];
    for (let row = Math.floor(y0 / CHUNK); row * CHUNK < y1; row++) {
      for (let column = Math.floor(x0 / CHUNK); column * CHUNK < x1; column++) {
        const part = this.parts[row * this.columns + column];
        if (!part) continue;
        if (!part.painted) this.paintAll(part, column * CHUNK, row * CHUNK, put);
        this.paintSome(part.urgent, URGENT_PER_IMAGE, put);
        seen.push(part);
      }
    }
    let repainted = 0;
    for (const part of seen) {
      if (!part.faded || repainted === PARTS_PER_IMAGE) continue;
      const index = this.parts.indexOf(part);
      const row = Math.floor(index / this.columns);
      this.paintAll(part, (index % this.columns) * CHUNK, row * CHUNK, put);
      repainted++;
    }
    let budget = CELLS_PER_IMAGE;
    for (let count = 0; count < seen.length && budget > 0; count++) {
      this.turn = (this.turn + 1) % seen.length;
      const part = seen[this.turn];
      if (part) budget -= this.paintSome(part.stale, budget, put);
    }
    this.waiting = seen.some((part) => part.faded || part.urgent.size + part.stale.size > 0);
  }

  /** Finds out again how deep the water is, after the land has changed. */
  private measure(): void {
    this.moved = false;
    const { width } = this.map;
    depthsOf(this.map, this.terrain).forEach((depth, at) => {
      if (depth === this.depths[at]) return;
      this.depths[at] = depth;
      // Each cell blends into all around it.
      const [x, y] = [at % width, Math.floor(at / width)];
      for (let line = Math.max(0, y - 1); line <= Math.min(this.map.height - 1, y + 1); line++) {
        for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column++) {
          this.markStale(column, line, false);
        }
      }
    });
  }

  /** Gives the water its tones. They end in dots, and not at the border of a cell. */
  private paintDepth(x: number, y: number, inks: Uint8Array, start: number, row: number): void {
    const { width, height } = this.map;
    const depthAt = (column: number, line: number) => {
      const cellX = Math.min(width - 1, Math.max(0, column));
      const cellY = Math.min(height - 1, Math.max(0, line));
      return this.depths[cellY * width + cellX] ?? 0;
    };
    const around = [-1, 0, 1].map((line) =>
      [-1, 0, 1].map((column) => depthAt(x + column, y + line)),
    );
    if (Math.max(...around.flat()) < TONES[0]) return;
    for (let py = 0; py < CELL; py++) {
      // Between the middles of four cells.
      const down = (py + 0.5) / CELL + 0.5;
      const [above, below] = [around[Math.floor(down)], around[Math.floor(down) + 1]];
      const shareY = down % 1;
      for (let px = 0; px < CELL; px++) {
        const at = start + py * row + px;
        if (inks[at] !== WATER) continue;
        const side = (px + 0.5) / CELL + 0.5;
        const [column, shareX] = [Math.floor(side), side % 1];
        const over = (above?.[column] ?? 0) * (1 - shareX) + (above?.[column + 1] ?? 0) * shareX;
        const under = (below?.[column] ?? 0) * (1 - shareX) + (below?.[column + 1] ?? 0) * shareX;
        // Where two tones meet, every other pixel has the next one already.
        const dots = ((px + py) % 2) * 2.4 + (py % 2) * 1.2;
        const depth = over * (1 - shareY) + under * shareY + dots;
        inks[at] = WATER + TONES.filter((tone) => depth >= tone).length;
      }
    }
  }

  /** Says how many cells it has painted. */
  private paintSome(cells: Set<number>, budget: number, put: PutGround): number {
    let count = 0;
    for (const at of cells) {
      if (count === budget) break;
      count++;
      cells.delete(at);
      const [x, y] = [at % this.map.width, Math.floor(at / this.map.width)];
      this.paintCell(x, y, CELL_INKS, 0, CELL);
      put(x, y, 1, 1, CELL_INKS);
    }
    return count;
  }

  private paintAll(part: Part, left: number, top: number, put: PutGround): void {
    const width = Math.min(CHUNK, this.map.width - left);
    const height = Math.min(CHUNK, this.map.height - top);
    const row = width * CELL;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        this.paintCell(left + x, top + y, PART_INKS, (y * row + x) * CELL, row);
      }
    }
    put(left, top, width, height, PART_INKS);
    part.painted = true;
    part.faded = false;
  }

  /** `start` is the first pixel of the cell, and `row` is how many there are in a row. */
  private paintCell(x: number, y: number, inks: Uint8Array, start: number, row: number): void {
    const { width, height } = this.map;
    const at = y * width + x;
    const kind = this.terrain[at] ?? 0;
    const level = this.levels[at] ?? 0;
    const dot = (ink: number, dx: number, dy: number, w: number, h: number) => {
      for (let line = dy; line < dy + h; line++) {
        const from = start + line * row + dx;
        inks.fill(ink, from, from + w);
      }
    };
    const surface = (index: number) => {
      if (this.flooded.has(index)) return FLOODED;
      const other = layer(this.terrain[index] ?? 0);
      if (other === 0) return (this.levels[index] ?? 0) > 0 ? ICE : WATER;
      if (isSnowy(this.dresses[index] ?? 0)) return SNOW;
      if (other === 1) return SAND;
      if (this.terrain[index] === Terrain.burnt || this.charred.has(index)) return CHARRED;
      return GRASS + (this.terrain[index] === Terrain.meadow ? (this.levels[index] ?? 0) : 4);
    };
    dot(surface(at), 0, 0, CELL, CELL);

    const own = this.heightOf(at);
    const around = [
      y > 0 ? at - width : at,
      x < width - 1 ? at + 1 : at,
      y < height - 1 ? at + width : at,
      x > 0 ? at - 1 : at,
    ];
    around.forEach((other, side) => {
      const next = around[(side + 1) % 4] ?? at;
      const height = this.heightOf(other);
      if (height > own && this.heightOf(next) === height) {
        // The higher ground reaches into the corner in steps, which rounds the shore.
        for (let step = 0; step < 6; step++) {
          const length = Math.ceil((6 - step) * 0.8);
          dot(
            surface(other),
            side < 2 ? CELL - length : 0,
            side === 1 || side === 2 ? CELL - 1 - step : step,
            length,
            1,
          );
        }
      } else if (height === own && surface(other) !== surface(at)) {
        for (let tuft = 0; tuft < 5; tuft++) {
          const along = speckle(at, side * 8 + tuft) % 14;
          const reach = 2 + (speckle(at, side * 8 + tuft + 100) % 4);
          const vertical = side % 2 === 0;
          dot(
            surface(other),
            vertical ? along : side === 1 ? CELL - reach : 0,
            vertical ? (side === 2 ? CELL - reach : 0) : along,
            vertical ? 2 : reach,
            vertical ? reach : 2,
          );
        }
      }
    });

    if (surface(at) === FLOODED) {
      for (let eddy = 0; eddy < 2; eddy++) {
        const [ex, ey] = [speckle(at, 120 + eddy) % 11, 2 + (speckle(at, 122 + eddy) % 12)];
        dot(EDDY, ex, ey, 4 + (speckle(at, 124 + eddy) % 2), 1);
      }
      // The tips of the grass.
      if (kind === Terrain.meadow && speckle(at, 126) % 2 === 0) {
        const [bx, by] = [2 + (speckle(at, 20) % 11), 3 + (speckle(at, 40) % 9)];
        dot(BLADE + 4, bx, by, 1, 3);
        dot(BLADE + 4, bx + 2, by + 1, 1, 2);
      }
      return;
    }
    const depth = this.cracks.get(at) ?? 0;
    if (depth > 0) {
      this.paintCrack(at, depth, dot);
      return;
    }
    if (surface(at) === ICE) {
      for (let line = 0; line < 2; line++) {
        const [cx, cy] = [speckle(at, 90 + line) % 11, 3 + (speckle(at, 92 + line) % 10)];
        dot(CRACK, cx, cy, 3, 1);
        dot(CRACK, cx + 3, cy - 1, 2, 1);
      }
    } else if (surface(at) === SNOW) {
      for (let spot = 0; spot < 2; spot++) {
        dot(DRIFT, speckle(at, 94 + spot) % 12, 2 + (speckle(at, 96 + spot) % 12), 4, 1);
      }
      // The tips of the grass.
      if (kind === Terrain.meadow && level > 1) {
        const [bx, by] = [1 + (speckle(at, 20) % 13), 1 + (speckle(at, 40) % 11)];
        dot(BLADE + level, bx, by, 1, 3);
        dot(BLADE + level, bx + 1, by + 1, 1, 2);
      }
    } else if (kind === Terrain.water) {
      const isShore = this.paintShore(x, y, inks, start, row);
      this.paintDepth(x, y, inks, start, row);
      if (isShore && isReed({ ...this.map, terrain: this.terrain }, at)) {
        // They are not only for the eye: fish hide between them.
        const left = speckle(at, 6) % 2 === 0 ? 1 : 11;
        for (const [stalk, high] of [5, 7, 4].entries()) {
          dot(REED, left + stalk + (stalk === 2 ? 1 : 0), 9 - high, 1, high);
          if (stalk < 2) dot(CATTAIL, left + stalk, 9 - high, 1, 2);
        }
      } else if (isShore && speckle(at, 7) % 6 === 0) {
        const left = 2 + (speckle(at, 8) % 8);
        dot(PAD, left, 10, 4, 1);
        dot(PAD, left - 1, 11, 6, 1);
        dot(PAD, left, 12, 3, 1);
        if (speckle(at, 9) % 2 === 0) dot(LILY, left + 1, 9, 2, 2);
      }
    } else if (kind === Terrain.sand) {
      if (speckle(at, 1) % 3 === 0) {
        dot(GRAIN, speckle(at, 2) % 13, 3 + (speckle(at, 3) % 10), 2, 1);
      }
      const [px, py] = [1 + (speckle(at, 10) % 12), 2 + (speckle(at, 11) % 11)];
      const find = speckle(at, 12) % 11;
      if (find === 0) {
        dot(SHELL, px, py, 2, 1);
        dot(GRAIN, px, py + 1, 2, 1);
      } else if (find < 3) {
        dot(PEBBLE, px, py, 2, 2);
        dot(GRAIN, px + 2, py + 1, 1, 1);
      }
    } else if (surface(at) === CHARRED) {
      for (let spot = 0; spot < 5; spot++) {
        dot(SOOT, speckle(at, 70 + spot) % 14, 1 + (speckle(at, 80 + spot) % 13), 2, 1);
      }
    } else {
      const shown = kind === Terrain.meadow ? level : 4;
      for (let blade = 0; blade <= shown; blade++) {
        const bx = 1 + (speckle(at, 20 + blade) % 13);
        const by = 1 + (speckle(at, 40 + blade) % 11);
        dot(TIP + shown, bx, by, 1, 1);
        dot(BLADE + shown, bx, by + 1, 1, 2);
        dot(BLADE + shown, bx + 1, by + 1, 1, 2);
      }
      const drawFlowers = (count: number) => {
        // Flowers of a kind stand together.
        const petals = FLOWERS[speckle((y >> 2) * width + (x >> 2), 63) % 4] ?? 0;
        for (let flower = 0; flower < count; flower++) {
          const fx = 1 + (speckle(at, 65 + flower) % 12);
          const fy = 1 + (speckle(at, 68 + flower) % 12);
          dot(petals, fx, fy + 1, 3, 1);
          dot(petals, fx + 1, fy, 1, 3);
          dot(POLLEN, fx + 1, fy + 1, 1, 1);
        }
      };
      if (this.blooming.has(at)) {
        // Some crumbs of earth, and what grows between them.
        for (let crumb = 0; crumb < 3; crumb++) {
          dot(LITTER, speckle(at, 112 + crumb) % 14, speckle(at, 115 + crumb) % 15, 2, 1);
        }
        drawFlowers(2 + (speckle(at, 64) % 2));
        return;
      }
      if (shown < 4) return;
      const isWood = (index: number) => this.terrain[index] === Terrain.tree;
      if (isWood(at) || around.some(isWood)) {
        for (let leaf = 0; leaf < 4; leaf++) {
          dot(LITTER, speckle(at, 100 + leaf) % 15, speckle(at, 104 + leaf) % 16, 2, 1);
        }
        if (speckle(at, 108) % 8 === 0) {
          const [mx, my] = [speckle(at, 109) % 13, 10 + (speckle(at, 110) % 3)];
          dot(CAP, mx, my, 3, 1);
          dot(STEM, mx + 1, my, 1, 3);
          dot(CAP, mx, my - 1, 3, 1);
        }
      } else if (speckle(at, 60) % 9 === 0) {
        drawFlowers(1 + (speckle(at, 64) % 3));
      }
    }
  }
  /** Gives open water its foam, and says whether there is any land beside it. */
  private paintShore(x: number, y: number, inks: Uint8Array, start: number, row: number): boolean {
    const { width, height } = this.map;
    // The nine cells around, each of them with a bit.
    let land = 0;
    for (let index = 0; index < 9; index++) {
      const [cx, cy] = [x + (index % 3) - 1, y + Math.floor(index / 3) - 1];
      if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
      if (this.heightOf(cy * width + cx) > 0) land |= 1 << index;
    }
    if (land === 0) return false;
    const isLand = (px: number, py: number) => {
      const [side, line] = [Math.floor(px / CELL) + 1, Math.floor(py / CELL) + 1];
      if (side !== 1 || line !== 1) return (land & (1 << (line * 3 + side))) !== 0;
      const ink = inks[start + py * row + px] ?? WATER;
      return ink !== ICE && (ink < WATER || ink > FOAM + 2);
    };
    for (let py = 0; py < CELL; py++) {
      for (let px = 0; px < CELL; px++) {
        if (inks[start + py * row + px] !== WATER) continue;
        const near = RINGS.findIndex((ring) => ring.some(([dx, dy]) => isLand(px + dx, py + dy)));
        if (near >= 0) inks[start + py * row + px] = FOAM + near;
      }
    }
    return true;
  }
}
