import { Terrain } from '../sim/index.ts';
import { CELL, type Size } from './camera.ts';

/** From bare earth to thick grass. */
const MEADOW = ['#c4b06a', '#aab05f', '#8fac56', '#84a852', '#7ba34f'] as const;
const BLADES = ['#a89653', '#92994e', '#7a9848', '#6f9445', '#638d40'] as const;
const WATER = '#4391c6';
const FOAM = '#c4e3ee';
const SAND = '#e8d6a5';
const GRAIN = '#d3bf88';
/** Where a fire was, until something grows there. */
const CHARRED = '#7d6d58';
const SOOT = '#5f5245';

/** The color of each kind of terrain from high above. */
export const TERRAIN_COLORS: Readonly<Record<number, string>> = {
  [Terrain.meadow]: '#84a852',
  [Terrain.water]: WATER,
  [Terrain.sand]: SAND,
  [Terrain.rock]: '#a5a298',
  [Terrain.tree]: '#3f7a48',
  [Terrain.bush]: '#5f9a55',
  [Terrain.burnt]: '#6b5f50',
};

/** Cells along each side of a chunk. */
const CHUNK = 12;

/** Always the same number for a cell, so that the ground looks the same after a new painting. */
const speckle = (at: number, which: number) =>
  Math.imul((at + 1) * 31 + which * 7919, 0x9e37_79b1) >>> 20;

/** How high the ground is where two kinds of it meet: the higher one gets round corners. */
const layer = (kind: number) => (kind === Terrain.water ? 0 : kind === Terrain.sand ? 1 : 2);

/**
 * So many cells of each part are painted again for an image. The others wait: grass is not in a
 * hurry.
 */
const CELLS_PER_IMAGE = 2;
/** What a user or a fire has changed shows up sooner. */
const URGENT_PER_IMAGE = 40;

interface Part {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D | null;
  painted: boolean;
  /** The cells that look different now. */
  stale: Set<number>;
  urgent: Set<number>;
}

/**
 * The ground of the whole map, painted in parts. A part is painted when it is on the screen for the
 * first time, and after that only the cells that have changed.
 */
export class Ground {
  private readonly parts: Part[] = [];
  private readonly columns: number;
  private readonly rows: number;
  private readonly charred = new Set<number>();

  constructor(
    private readonly map: Size,
    private readonly terrain: Uint8Array,
    private readonly levels: Uint8Array,
  ) {
    this.columns = Math.ceil(map.width / CHUNK);
    this.rows = Math.ceil(map.height / CHUNK);
    for (let index = 0; index < this.columns * this.rows; index++) {
      const canvas = document.createElement('canvas');
      canvas.width = CHUNK * CELL;
      canvas.height = CHUNK * CELL;
      const context = canvas.getContext('2d', { alpha: false });
      this.parts.push({ canvas, context, painted: false, stale: new Set(), urgent: new Set() });
    }
  }

  /** To be called after a cell has changed. */
  update(at: number, newKind: boolean): void {
    if (newKind || this.levels[at] !== 0) this.charred.delete(at);
    this.refresh(at, newKind);
  }

  /** Shows that a cell has burnt down. */
  char(at: number): void {
    this.charred.add(at);
    this.refresh(at, true);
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
  }

  private markStale(x: number, y: number, urgent: boolean): void {
    const part = this.parts[Math.floor(y / CHUNK) * this.columns + Math.floor(x / CHUNK)];
    if (part?.painted) (urgent ? part.urgent : part.stale).add(y * this.map.width + x);
  }

  /** Whether something is left for the next image. Then it is drawn, also in a pause. */
  waiting = false;

  /** Draws all that is visible. `left` and `top` are where the map begins on the screen. */
  draw(context: CanvasRenderingContext2D, left: number, top: number, zoom: number): void {
    const side = CHUNK * CELL * zoom;
    this.waiting = false;
    const { width, height } = context.canvas;
    for (let row = 0; row < this.rows; row++) {
      for (let column = 0; column < this.columns; column++) {
        // Whole pixels, so that there are no gaps between the parts.
        const x = Math.round(left + column * side);
        const y = Math.round(top + row * side);
        const right = Math.round(left + (column + 1) * side);
        const bottom = Math.round(top + (row + 1) * side);
        if (right <= 0 || bottom <= 0 || x >= width || y >= height) continue;
        const part = this.parts[row * this.columns + column];
        if (!part) continue;
        if (!part.painted) this.paintAll(part, column * CHUNK, row * CHUNK);
        this.paintSome(part, part.urgent, URGENT_PER_IMAGE);
        this.paintSome(part, part.stale, CELLS_PER_IMAGE);
        this.waiting ||= part.urgent.size + part.stale.size > 0;
        context.drawImage(part.canvas, x, y, right - x, bottom - y);
      }
    }
  }

  private paintSome(part: Part, cells: Set<number>, budget: number): void {
    for (const at of cells) {
      if (budget-- === 0) return;
      cells.delete(at);
      this.paint(part, at % this.map.width, Math.floor(at / this.map.width));
    }
  }

  private paintAll(part: Part, left: number, top: number): void {
    const { width, height } = this.map;
    for (let y = top; y < Math.min(height, top + CHUNK); y++) {
      for (let x = left; x < Math.min(width, left + CHUNK); x++) this.paint(part, x, y);
    }
    part.painted = true;
  }

  private paint({ context }: Part, x: number, y: number): void {
    if (context) this.paintCell(context, x, y, (x % CHUNK) * CELL, (y % CHUNK) * CELL);
  }

  private paintCell(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    px: number,
    py: number,
  ): void {
    const { width, height } = this.map;
    const at = y * width + x;
    const kind = this.terrain[at] ?? 0;
    const level = this.levels[at] ?? 0;
    const dot = (color: string, dx: number, dy: number, w: number, h: number) => {
      context.fillStyle = color;
      context.fillRect(px + dx, py + dy, w, h);
    };
    const colorOf = (index: number) => {
      const other = layer(this.terrain[index] ?? 0);
      if (other < 2) return other === 0 ? WATER : SAND;
      if (this.terrain[index] === Terrain.burnt || this.charred.has(index)) return CHARRED;
      return MEADOW[this.terrain[index] === Terrain.meadow ? (this.levels[index] ?? 0) : 4] ?? '';
    };
    dot(colorOf(at), 0, 0, CELL, CELL);

    const own = layer(kind);
    const around = [
      y > 0 ? at - width : at,
      x < width - 1 ? at + 1 : at,
      y < height - 1 ? at + width : at,
      x > 0 ? at - 1 : at,
    ];
    around.forEach((other, side) => {
      const next = around[(side + 1) % 4] ?? at;
      const height = layer(this.terrain[other] ?? 0);
      if (height > own && layer(this.terrain[next] ?? 0) === height) {
        // The higher ground reaches into the corner in steps, which rounds the shore.
        for (let step = 0; step < 6; step++) {
          const length = Math.ceil((6 - step) * 0.8);
          dot(
            colorOf(other),
            side < 2 ? CELL - length : 0,
            side === 1 || side === 2 ? CELL - 1 - step : step,
            length,
            1,
          );
        }
      } else if (height === own && own === 2 && colorOf(other) !== colorOf(at)) {
        for (let tuft = 0; tuft < 5; tuft++) {
          const along = speckle(at, side * 8 + tuft) % 14;
          const reach = 2 + (speckle(at, side * 8 + tuft + 100) % 4);
          const vertical = side % 2 === 0;
          dot(
            colorOf(other),
            vertical ? along : side === 1 ? CELL - reach : 0,
            vertical ? (side === 2 ? CELL - reach : 0) : along,
            vertical ? 2 : reach,
            vertical ? reach : 2,
          );
        }
      }
    });

    if (kind === Terrain.water) {
      if (layer(this.terrain[around[0] ?? at] ?? 0) > 0) {
        const from = layer(this.terrain[around[3] ?? at] ?? 0) > 0 ? 5 : 0;
        const to = layer(this.terrain[around[1] ?? at] ?? 0) > 0 ? CELL - 5 : CELL;
        dot(FOAM, from, 0, to - from, 1);
      }
    } else if (kind === Terrain.sand) {
      if (speckle(at, 1) % 3 === 0) {
        dot(GRAIN, speckle(at, 2) % 13, 3 + (speckle(at, 3) % 10), 2, 1);
      }
    } else if (colorOf(at) === CHARRED) {
      for (let spot = 0; spot < 5; spot++) {
        dot(SOOT, speckle(at, 70 + spot) % 14, 1 + (speckle(at, 80 + spot) % 13), 2, 1);
      }
    } else {
      const shown = kind === Terrain.meadow ? level : 4;
      for (let blade = 0; blade <= shown; blade++) {
        const bx = 1 + (speckle(at, 20 + blade) % 13);
        const by = 1 + (speckle(at, 40 + blade) % 11);
        dot(BLADES[shown] ?? '', bx, by, 1, 3);
        dot(BLADES[shown] ?? '', bx + 1, by + 1, 1, 2);
      }
      if (shown === 4 && speckle(at, 60) % 14 === 0) {
        const [fx, fy] = [2 + (speckle(at, 61) % 11), 2 + (speckle(at, 62) % 11)];
        const petals = speckle(at, 63) % 3 === 0 ? '#f0c9d8' : '#fbf6ea';
        dot(petals, fx, fy + 1, 3, 1);
        dot(petals, fx + 1, fy, 1, 3);
        dot('#e5b13f', fx + 1, fy + 1, 1, 1);
      }
    }
  }
}
