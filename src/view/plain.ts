import { CELL } from './camera.ts';
import { CHUNK, type PutGround } from './ground.ts';
import { toBytes } from './palette.ts';
import { RIPPLE, RIPPLE_STEPS, type Box, type Land, type Painter, type View } from './painter.ts';
import { LAYERS, STRIP, type Strip } from './scenery.ts';
import { getMirror, getSprites, type Sprite } from './sprites.ts';

/** So many rows share a canvas. A single one for a giant map would be too large for an iPhone. */
export const SHEET_ROWS = 16;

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

/**
 * Draws without the help of the graphics card. The ground is kept in parts and the scenery in strips,
 * each of them painted once and then drawn as a whole.
 */
export class PlainPainter implements Painter {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly atlas = getSprites().atlas;
  private readonly mirror = getMirror();
  private readonly parts: CanvasRenderingContext2D[] = [];
  private readonly columns: number;
  /** The strips of the rows, below each other. */
  private readonly sheets: readonly CanvasRenderingContext2D[];
  private colors: Uint32Array;
  private view!: View;

  constructor(private readonly land: Land) {
    const { map, scenery } = land;
    this.colors = toPixels(land.inks);
    this.context = createContext(1, 1, false);
    this.canvas = this.context.canvas;
    this.columns = Math.ceil(map.width / CHUNK);
    this.sheets = Array.from({ length: Math.ceil(map.height / SHEET_ROWS) }, () =>
      createContext(map.width * CELL, SHEET_ROWS * LAYERS.length * STRIP, true),
    );
    for (const strip of scenery.strips) this.paintStrip(strip, 0, map.width);
  }

  readonly putGround: PutGround = (x, y, width, height, inks) => {
    const index = Math.floor(y / CHUNK) * this.columns + Math.floor(x / CHUNK);
    const part = (this.parts[index] ??= createContext(CHUNK * CELL, CHUNK * CELL, false));
    const image = part.createImageData(width * CELL, height * CELL);
    const pixels = new Uint32Array(image.data.buffer);
    for (let at = 0; at < pixels.length; at++) pixels[at] = this.colors[inks[at] ?? 0] ?? 0;
    part.putImageData(image, (x % CHUNK) * CELL, (y % CHUNK) * CELL);
  };

  changeInks(): boolean {
    this.colors = toPixels(this.land.inks);
    return false;
  }

  /** A tree reaches into the cells beside it, so all of them are painted again. */
  changeStrip(at: number, strip: Strip): void {
    const x = at % this.land.map.width;
    const { sheet, top } = this.sheetOf(strip);
    sheet.save();
    sheet.beginPath();
    sheet.rect((x - 1) * CELL, top, CELL * 3, STRIP);
    sheet.clip();
    sheet.clearRect((x - 1) * CELL, top, CELL * 3, STRIP);
    this.paintStrip(strip, x - 2, x + 3);
    sheet.restore();
  }

  private sheetOf({ row, layer }: Strip): { sheet: CanvasRenderingContext2D; top: number } {
    return {
      sheet: this.sheets[Math.floor(row / SHEET_ROWS)] as CanvasRenderingContext2D,
      top: ((row % SHEET_ROWS) * LAYERS.length + layer) * STRIP,
    };
  }

  private paintStrip(strip: Strip, from: number, to: number): void {
    const { sheet, top } = this.sheetOf(strip);
    const shift = top + STRIP - (strip.foot + 2);
    this.land.scenery.each(strip, from, to, ({ x, y, width, height }, left, above) => {
      sheet.drawImage(
        this.atlas,
        x,
        y,
        width,
        height,
        left,
        Math.round(above + shift),
        width,
        height,
      );
    });
  }

  start(view: View): void {
    this.view = view;
    const { canvas, context } = this;
    if (canvas.width !== view.width || canvas.height !== view.height) {
      canvas.width = view.width;
      canvas.height = view.height;
    }
    context.imageSmoothingEnabled = view.zoom < 1;
  }

  drawGround(step: number): void {
    const { context, view, land } = this;
    const { left, top, zoom, bounds } = view;
    const { x0, x1, y0, y1 } = bounds;
    const side = CHUNK * CELL * zoom;
    for (let row = Math.floor(y0 / CHUNK); row * CHUNK < y1; row++) {
      for (let column = Math.floor(x0 / CHUNK); column * CHUNK < x1; column++) {
        const part = this.parts[row * this.columns + column];
        if (!part) continue;
        // Whole pixels, so that there are no gaps between the parts.
        const [x, y] = [Math.round(left + column * side), Math.round(top + row * side)];
        const right = Math.round(left + (column + 1) * side);
        const bottom = Math.round(top + (row + 1) * side);
        context.drawImage(part.canvas, x, y, right - x, bottom - y);
      }
    }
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

  drawStrip(strip: Strip): void {
    const { left, top, zoom, width } = this.view;
    const { sheet, top: from } = this.sheetOf(strip);
    // Only what is on the screen.
    const x0 = Math.max(0, Math.floor(-left / zoom));
    const x1 = Math.min(sheet.canvas.width, Math.ceil((width - left) / zoom));
    if (x1 <= x0) return;
    this.context.drawImage(
      sheet.canvas,
      x0,
      from,
      x1 - x0,
      STRIP,
      Math.round(left + x0 * zoom),
      Math.round(top + (strip.foot + 2 - STRIP) * zoom),
      Math.round((x1 - x0) * zoom),
      Math.round(STRIP * zoom),
    );
  }

  castShadow(): void {
    // Moving shadows would take too long here. The small ones below everything have to do.
  }

  stamp(sprite: Sprite, x: number, y: number, alpha = 1): void {
    const { left, top, zoom } = this.view;
    const { width, height } = sprite;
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
    for (const { canvas } of [this.context, ...this.parts.filter(Boolean), ...this.sheets]) {
      canvas.width = 0;
    }
  }
}
