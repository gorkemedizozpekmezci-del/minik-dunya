import { CELL } from './camera.ts';
import { CHUNK, type PutGround } from './ground.ts';
import type { Light, Tone } from './lights.ts';
import { toBytes } from './palette.ts';
import { RIPPLE, RIPPLE_STEPS, type Box, type Land, type Painter, type View } from './painter.ts';
import { LAYERS, REACH, STRIP, type Strip } from './scenery.ts';
import { getMirror, getSprites, type Sprite } from './sprites.ts';

/** Colors as four bytes each, in the order of a canvas. */
export const toPixels = (colors: readonly string[]) =>
  new Uint32Array(Uint8Array.from(colors.flatMap((ink) => [...toBytes(ink), 255])).buffer);

function createContext(width: number, height: number, alpha: boolean): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha });
  if (!context) throw new Error('This browser cannot draw on a canvas');
  return context;
}

/** So many pixels along each side of a glow, and so many steps from its middle to its edge. */
const [HALO, STEPS] = [64, 12];
const toColor = (tone: Tone) => `rgb(${tone.map((part) => Math.round(part * 255)).join(' ')})`;

/** A rectangle on the map, in pixels of the art: from the first to before the last one. */
type Area = readonly [x0: number, y0: number, x1: number, y1: number];

/** A part of the map, with all that always stands there. */
interface Part {
  context: CanvasRenderingContext2D;
  /** The cells that look different now. */
  stale: Set<number>;
}
/** The cells whose plants reach between two columns of pixels. */
const cellsIn = (x0: number, x1: number) =>
  [Math.floor((x0 - REACH) / CELL), Math.ceil((x1 + REACH) / CELL)] as const;

/** What is seen of a sprite in an area: where it is in the atlas, and on the map, and its size. */
function cut({ x, y, width, height }: Sprite, left: number, top: number, [x0, y0, x1, y1]: Area) {
  const [toX, toY] = [Math.max(left, x0), Math.max(top, y0)];
  const [wide, high] = [Math.min(left + width, x1) - toX, Math.min(top + height, y1) - toY];
  if (wide <= 0 || high <= 0) return undefined;
  return [x + toX - left, y + toY - top, toX, toY, wide, high] as const;
}

/** From so many cells on, it is faster to paint all of a part. */
const MANY = 36;

/**
 * Draws without the help of the graphics card. The ground and all that stands on it are kept in parts,
 * which are drawn as a whole. After that, only what is in front of an animal has to be drawn again.
 */
export class PlainPainter implements Painter {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly atlas = getSprites().atlas;
  private readonly mirror = getMirror();
  private readonly parts: (Part | undefined)[] = [];
  private readonly columns: number;
  /** The numbers of the colors of the ground, row by row. */
  private readonly inks: Uint8Array;
  private colors: Uint32Array;
  private view!: View;
  /** All parts that are on the screen, where the camera was in the last two images. */
  private readonly backdrop = createContext(1, 1, false);
  private place = '';
  private kept = false;
  private readonly halos = new Map<string, HTMLCanvasElement>();
  /** In which image something was last drawn over the scenery of a cell, and those of now by row. */
  private readonly covered: Uint32Array;
  private readonly coveredIn: number[][];
  /** Which part of each of these cells is covered: from the first to before the last pixel. */
  private readonly covers: Uint8Array;
  private image = 0;

  constructor(private readonly land: Land) {
    const { map } = land;
    this.colors = toPixels(land.inks);
    this.context = createContext(1, 1, false);
    this.canvas = this.context.canvas;
    this.columns = Math.ceil(map.width / CHUNK);
    this.inks = new Uint8Array(map.width * CELL * map.height * CELL);
    this.covered = new Uint32Array(map.width * map.height);
    this.covers = new Uint8Array(map.width * map.height * 4);
    this.coveredIn = Array.from({ length: map.height }, () => []);
  }

  readonly putGround: PutGround = (x, y, width, height, inks) => {
    const row = this.land.map.width * CELL;
    for (let line = 0; line < height * CELL; line++) {
      const from = line * width * CELL;
      this.inks.set(inks.subarray(from, from + width * CELL), (y * CELL + line) * row + x * CELL);
    }
    const index = Math.floor(y / CHUNK) * this.columns + Math.floor(x / CHUNK);
    const part = (this.parts[index] ??= {
      context: createContext(CHUNK * CELL, CHUNK * CELL, false),
      stale: new Set(),
    });
    for (let line = y; line < y + height; line++) {
      for (let column = x; column < x + width; column++) {
        part.stale.add(line * this.land.map.width + column);
      }
    }
  };

  changeInks(): boolean {
    this.colors = toPixels(this.land.inks);
    return false;
  }

  /** A tree reaches into the cells around it. */
  changeStrip(at: number): void {
    const { width, height } = this.land.map;
    const [x, y] = [at % width, Math.floor(at / width)];
    for (let line = Math.max(0, y - 2); line <= Math.min(height - 1, y + 1); line++) {
      for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column++) {
        const index = Math.floor(line / CHUNK) * this.columns + Math.floor(column / CHUNK);
        this.parts[index]?.stale.add(line * width + column);
      }
    }
  }

  /** Brings a part up to date, which begins at some cell. */
  private refresh(part: Part, left: number, top: number): void {
    const { stale, context } = part;
    if (stale.size === 0) return;
    const { width, height } = this.land.map;
    const origin = [left * CELL, top * CELL] as const;
    if (stale.size > MANY) {
      const right = Math.min(width, left + CHUNK) * CELL;
      const bottom = Math.min(height, top + CHUNK) * CELL;
      this.paint(context, origin, [...origin, right, bottom]);
    } else {
      for (const at of stale) {
        const [x, y] = [(at % width) * CELL, Math.floor(at / width) * CELL];
        this.paint(context, origin, [x, y, x + CELL, y + CELL]);
      }
    }
    stale.clear();
  }

  /** Paints an area: first the ground, then the shadows on it, and then all that stands there. */
  private paint(
    context: CanvasRenderingContext2D,
    [left, top]: readonly [number, number],
    area: Area,
  ): void {
    const { inks, colors, land } = this;
    const [x0, y0, x1, y1] = area;
    const row = land.map.width * CELL;
    const image = context.createImageData(x1 - x0, y1 - y0);
    const pixels = new Uint32Array(image.data.buffer);
    let next = 0;
    for (let y = y0; y < y1; y++) {
      for (let at = y * row + x0; at < y * row + x1; at++) {
        pixels[next++] = colors[inks[at] ?? 0] ?? 0;
      }
    }
    context.putImageData(image, x0 - left, y0 - top);

    const put = (sprite: Sprite, x: number, y: number) => {
      const part = cut(sprite, x, y, area);
      if (!part) return;
      const [fromX, fromY, toX, toY, width, height] = part;
      context.drawImage(
        this.atlas,
        ...([fromX, fromY, width, height] as const),
        ...([toX - left, toY - top, width, height] as const),
      );
    };
    const strips = this.stripsIn(y0, y1);
    const [from, to] = cellsIn(x0, x1);
    for (const strip of strips) land.scenery.eachContact(strip, from, to, put);
    for (const strip of strips) land.scenery.each(strip, from, to, put);
  }

  /** All strips that could be seen between two rows of pixels, from back to front. */
  private stripsIn(y0: number, y1: number): readonly Strip[] {
    const { strips } = this.land.scenery;
    const first = Math.max(0, Math.floor((y0 - CELL) / CELL));
    const last = Math.min(this.land.map.height, Math.ceil((y1 + STRIP) / CELL));
    return strips.slice(first * LAYERS.length, last * LAYERS.length);
  }

  start(view: View): void {
    this.view = view;
    const { canvas, context } = this;
    if (canvas.width !== view.width || canvas.height !== view.height) {
      canvas.width = view.width;
      canvas.height = view.height;
    }
    context.imageSmoothingEnabled = view.zoom < 1;
    this.image++;
    for (const cells of this.coveredIn) cells.length = 0;
  }

  /** Where a part is on the screen. On whole pixels, so that there are no gaps between the parts. */
  private frameOf(column: number, row: number): readonly [number, number, number, number] {
    const { left, top, zoom } = this.view;
    const side = CHUNK * CELL * zoom;
    const [x, y] = [Math.round(left + column * side), Math.round(top + row * side)];
    const right = Math.round(left + (column + 1) * side);
    return [x, y, right - x, Math.round(top + (row + 1) * side) - y];
  }

  drawGround(step: number): void {
    const { view, land } = this;
    const { x0, x1, y0, y1 } = view.bounds;
    this.drawParts();
    for (let y = y0; y < y1; y++) {
      for (const wave of [0, 1]) {
        // All x with (7x + 13y + step) % 23 = wave, without a look at the others: 7 × 10 % 23 = 1.
        const first = (((wave - y * 13 - step) * 10) % RIPPLE_STEPS) + RIPPLE_STEPS;
        for (let x = first % RIPPLE_STEPS; x < x1; x += RIPPLE_STEPS) {
          if (x < x0 || !land.scenery.isOpenWater(y * land.map.width + x)) continue;
          this.fill(RIPPLE, x * CELL + 4, y * CELL + 7, 7, 1);
        }
      }
    }
  }

  /** As long as the camera stands still, only the parts that have changed are drawn again. */
  private drawParts(): void {
    const { context, backdrop, view } = this;
    const { left, top, zoom, width, height, bounds } = view;
    const place = [left, top, zoom, width, height].join(' ');
    const still = place === this.place;
    const fresh = still && !this.kept;
    if (fresh) {
      backdrop.canvas.width = width;
      backdrop.canvas.height = height;
      backdrop.imageSmoothingEnabled = zoom < 1;
    }
    this.place = place;
    this.kept = still;
    const target = still ? backdrop : context;
    for (let row = Math.floor(bounds.y0 / CHUNK); row * CHUNK < bounds.y1; row++) {
      for (let column = Math.floor(bounds.x0 / CHUNK); column * CHUNK < bounds.x1; column++) {
        const part = this.parts[row * this.columns + column];
        if (!part) continue;
        if (still && !fresh && part.stale.size === 0) continue;
        this.refresh(part, column * CHUNK, row * CHUNK);
        target.drawImage(part.context.canvas, ...this.frameOf(column, row));
      }
    }
    if (still) context.drawImage(backdrop.canvas, 0, 0);
  }

  /** Remembers that something was drawn over the scenery of some cells, and may belong behind it. */
  private note(x0: number, y0: number, x1: number, y1: number): void {
    const { map, scenery } = this.land;
    const { width, height } = map;
    const { covered, covers } = this;
    const [left, right] = [Math.max(0, Math.floor(x0 / CELL)), Math.min(width - 1, x1 / CELL)];
    const bottom = Math.min(height - 1, y1 / CELL);
    for (let y = Math.max(0, Math.floor(y0 / CELL)); y <= bottom; y++) {
      const [from, to] = [Math.max(0, Math.floor(y0 - y * CELL)), Math.min(CELL, y1 - y * CELL)];
      for (let x = left; x <= right; x++) {
        const at = y * width + x;
        if (!scenery.isHiding(at)) continue;
        if (covered[at] !== this.image) {
          covered[at] = this.image;
          this.coveredIn[y]?.push(x);
          covers.fill(CELL, at * 4, at * 4 + 2);
          covers.fill(0, at * 4 + 2, at * 4 + 4);
        }
        const [start, end] = [Math.floor(x0 - x * CELL), Math.ceil(x1 - x * CELL)];
        covers[at * 4] = Math.min(covers[at * 4] ?? 0, Math.max(0, start));
        covers[at * 4 + 1] = Math.min(covers[at * 4 + 1] ?? 0, from);
        covers[at * 4 + 2] = Math.max(covers[at * 4 + 2] ?? 0, Math.min(CELL, end));
        covers[at * 4 + 3] = Math.max(covers[at * 4 + 3] ?? 0, Math.ceil(to));
      }
    }
  }

  /** It is there already. Only what is in front of something else has to be drawn again. */
  drawStrip(strip: Strip): void {
    const { scenery, map } = this.land;
    const last = Math.floor(strip.foot / CELL);
    for (let y = Math.max(0, Math.floor((strip.foot + 1 - STRIP) / CELL)); y <= last; y++) {
      for (const x of this.coveredIn[y] ?? []) {
        // Nothing reaches further than into the cells beside it.
        for (let column = Math.max(0, x - 1); column <= Math.min(map.width - 1, x + 1); column++) {
          if (scenery.has(strip, column)) this.drawAgain(strip, column, x, y);
        }
      }
    }
  }

  /** Draws what stands in a column of a strip once more, where it reaches into a cell. */
  private drawAgain(strip: Strip, column: number, cellX: number, cellY: number): void {
    const { covers, land } = this;
    const at = (cellY * land.map.width + cellX) * 4;
    const [left, top] = [cellX * CELL, cellY * CELL];
    const area: Area = [
      left + (covers[at] ?? 0),
      top + (covers[at + 1] ?? 0),
      left + (covers[at + 2] ?? 0),
      top + (covers[at + 3] ?? 0),
    ];
    land.scenery.each(strip, column, column + 1, (plant, plantX, plantY) => {
      const part = cut(plant, plantX, plantY, area);
      if (!part) return;
      const [fromX, fromY, toX, toY, width, height] = part;
      // Exactly where it is on the picture of its part.
      const [across, down] = [Math.floor(column / CHUNK), Math.floor(strip.row / CHUNK)];
      const [x, y, wide, high] = this.frameOf(across, down);
      const [stretchX, stretchY] = [wide / (CHUNK * CELL), high / (CHUNK * CELL)];
      this.context.drawImage(
        this.atlas,
        ...([fromX, fromY, width, height] as const),
        x + (toX - across * CHUNK * CELL) * stretchX,
        y + (toY - down * CHUNK * CELL) * stretchY,
        width * stretchX,
        height * stretchY,
      );
    });
  }

  castShadow(): void {
    // Moving shadows would take too long here. The small ones below everything have to do.
  }

  stamp(sprite: Sprite, x: number, y: number, alpha = 1): void {
    const { left, top, zoom } = this.view;
    const { width, height } = sprite;
    this.note(x - width / 2, y - height, x + width / 2 + 1, y + 2);
    if (alpha < 1) this.context.globalAlpha = alpha;
    this.context.drawImage(
      sprite.mirrored ? this.mirror : this.atlas,
      sprite.mirrored ? this.mirror.width - sprite.x - width : sprite.x,
      sprite.y,
      width,
      height,
      Math.round(left + (x - width / 2) * zoom),
      Math.round(top + (y - height + 1) * zoom),
      Math.round(width * zoom),
      Math.round(height * zoom),
    );
    if (alpha < 1) this.context.globalAlpha = 1;
  }

  fill(color: string, x: number, y: number, width: number, height: number): void {
    const { left, top, zoom } = this.view;
    this.note(x, y, x + width + 1, y + height + 1);
    this.context.fillStyle = color;
    this.context.fillRect(
      Math.round(left + x * zoom),
      Math.round(top + y * zoom),
      Math.ceil(width * zoom),
      Math.ceil(height * zoom),
    );
  }

  ring(
    color: string,
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    thickness: number,
  ): void {
    const { context } = this;
    const { left, top, zoom } = this.view;
    const [wide, high] = [radiusX, radiusY].map((radius) => radius + thickness / zoom + 1);
    if (wide && high) this.note(x - wide, y - high, x + wide, y + high);
    context.strokeStyle = color;
    context.lineWidth = thickness;
    context.beginPath();
    context.ellipse(
      left + x * zoom,
      top + y * zoom,
      radiusX * zoom,
      radiusY * zoom,
      0,
      0,
      Math.PI * 2,
    );
    context.stroke();
  }

  light(ambient: Tone, lights: readonly Light[]): void {
    const { context, view } = this;
    const { left, top, zoom, width, height } = view;
    if (ambient.some((part) => part < 1)) {
      context.globalCompositeOperation = 'multiply';
      context.fillStyle = toColor(ambient);
      context.fillRect(0, 0, width, height);
    }
    // A glow is added instead of real light. By day there is hardly anything to be seen of it.
    context.globalCompositeOperation = 'screen';
    const dark = 1 - Math.min(...ambient);
    for (const { x, y, radius, tone, strength } of lights) {
      const alpha = strength * (0.1 + dark * 0.5);
      const side = Math.round(radius * 2 * zoom);
      const [from, down] = [left + x * zoom - side / 2, top + y * zoom - side / 2];
      if (from > width || down > height || from + side < 0 || down + side < 0) continue;
      context.globalAlpha = alpha;
      context.drawImage(this.haloOf(tone), Math.round(from), Math.round(down), side, side);
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }

  /** A soft light in a color, which is painted once. */
  private haloOf(tone: Tone): HTMLCanvasElement {
    const color = toColor(tone);
    const known = this.halos.get(color);
    if (known) return known;
    const halo = createContext(HALO, HALO, true);
    const image = halo.createImageData(HALO, HALO);
    for (let at = 0; at < HALO * HALO; at++) {
      const [x, y] = [at % HALO, Math.floor(at / HALO)].map(
        (place) => (place + 0.5) / (HALO / 2) - 1,
      );
      const near = Math.max(0, 1 - (x ?? 0) ** 2 - (y ?? 0) ** 2) ** 2;
      const alpha = Math.round(near * STEPS) / STEPS;
      image.data.set([...tone.map((part) => part * 255), alpha * 255], at * 4);
    }
    halo.putImageData(image, 0, 0);
    this.halos.set(color, halo.canvas);
    return halo.canvas;
  }

  cover(color: string, alpha: number, boxes: readonly Box[]): void {
    const { context } = this;
    context.globalAlpha = alpha;
    context.fillStyle = color;
    for (const [x, y, width, height] of boxes) context.fillRect(x, y, width, height);
    context.globalAlpha = 1;
  }

  finish(): void {
    // Everything is on the canvas already.
  }

  dispose(): void {
    // An iPhone only gives back the memory of a canvas when it is empty.
    this.canvas.width = 0;
    this.backdrop.canvas.width = 0;
    for (const part of this.parts) if (part) part.context.canvas.width = 0;
  }
}
