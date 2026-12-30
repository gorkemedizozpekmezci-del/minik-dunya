import { Terrain } from '../sim/index.ts';
import { CELL, type Size } from './camera.ts';
import { getSprites, type Sprite } from './sprites.ts';

/** As tall as the tallest tree with its shadow. */
export const STRIP = 20;
/** Bushes are at the back of their cells, so that animals can stand in front of them. */
const LAYERS = [0, 1] as const;
const FEET = [0.5, 0.9] as const;
type Layer = (typeof LAYERS)[number];

/** All that stands in a row of the map with its feet on the same line. */
export interface Strip {
  row: number;
  layer: Layer;
  /** Where the feet are, in pixels of the art. */
  foot: number;
}

/** In which layer a kind of terrain stands, if it stands at all. */
function layerOf(kind: number | undefined): Layer | undefined {
  if (kind === Terrain.bush) return 0;
  return kind === Terrain.rock || kind === Terrain.tree || kind === Terrain.burnt ? 1 : undefined;
}

/**
 * Trees, rocks and bushes. A wood has more than a thousand of them, so each row is painted once and
 * then drawn as a whole. Animals are drawn between the rows.
 */
export class Scenery {
  /** The strips of all rows, below each other. */
  private readonly canvas = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D | null;
  /** How much stands in each strip. */
  private readonly used: Uint16Array;
  /** For each row of the map, from back to front. */
  private readonly strips: readonly (readonly Strip[])[];

  constructor(
    private readonly map: Size,
    private readonly terrain: Uint8Array,
    private readonly levels: Uint8Array,
  ) {
    this.canvas.width = map.width * CELL;
    this.canvas.height = map.height * LAYERS.length * STRIP;
    this.context = this.canvas.getContext('2d');
    this.used = new Uint16Array(map.height * LAYERS.length);
    this.strips = Array.from({ length: map.height }, (_, row) =>
      LAYERS.map((layer) => ({ row, layer, foot: (row + FEET[layer]) * CELL })),
    );
    terrain.forEach((kind, at) => {
      const layer = layerOf(kind);
      if (layer === undefined) return;
      this.count(at, layer, 1);
      this.paint(at, layer);
    });
  }

  /** The strips of a row that have something in them. */
  *rowOf(row: number): Generator<Strip> {
    for (const strip of this.strips[row] ?? []) {
      if ((this.used[row * LAYERS.length + strip.layer] ?? 0) > 0) yield strip;
    }
  }

  /** Paints a cell again after it has changed. `before` is what it was. */
  update(at: number, before: number): void {
    const [old, now] = [layerOf(before), layerOf(this.terrain[at])];
    if (old !== undefined) this.count(at, old, -1);
    if (now !== undefined) this.count(at, now, 1);
    if (old !== undefined) this.repaint(at, old);
    if (now !== undefined && now !== old) this.repaint(at, now);
  }

  draw(
    context: CanvasRenderingContext2D,
    { row, layer, foot }: Strip,
    left: number,
    top: number,
    zoom: number,
  ): void {
    // Only what is on the screen.
    const from = Math.max(0, Math.floor(-left / zoom));
    const to = Math.min(this.canvas.width, Math.ceil((context.canvas.width - left) / zoom));
    if (to <= from) return;
    context.drawImage(
      this.canvas,
      from,
      (row * LAYERS.length + layer) * STRIP,
      to - from,
      STRIP,
      Math.round(left + from * zoom),
      Math.round(top + (foot + 2 - STRIP) * zoom),
      Math.round((to - from) * zoom),
      Math.round(STRIP * zoom),
    );
  }

  private stripOf(at: number, layer: Layer): number {
    return Math.floor(at / this.map.width) * LAYERS.length + layer;
  }

  private count(at: number, layer: Layer, change: 1 | -1): void {
    const strip = this.stripOf(at, layer);
    this.used[strip] = (this.used[strip] ?? 0) + change;
  }

  /** A tree reaches into the cells beside it, so all of them are painted again. */
  private repaint(at: number, layer: Layer): void {
    const { context, map, terrain } = this;
    if (!context) return;
    const x = at % map.width;
    context.save();
    context.beginPath();
    context.rect((x - 1) * CELL, this.stripOf(at, layer) * STRIP, CELL * 3, STRIP);
    context.clip();
    context.clearRect((x - 1) * CELL, this.stripOf(at, layer) * STRIP, CELL * 3, STRIP);
    for (let nx = Math.max(0, x - 2); nx <= Math.min(map.width - 1, x + 2); nx++) {
      const neighbor = at - x + nx;
      if (layerOf(terrain[neighbor]) === layer) this.paint(neighbor, layer);
    }
    context.restore();
  }

  private paint(at: number, layer: Layer): void {
    const { atlas } = getSprites();
    const { x, y, width, height } = this.spriteAt(at);
    // Not all in a line.
    const nudge = ((at * 13) % 5) - 2;
    const left = Math.round(((at % this.map.width) + 0.5) * CELL + nudge - width / 2);
    const top = (this.stripOf(at, layer) + 1) * STRIP - height;
    this.context?.drawImage(atlas, x, y, width, height, left, top, width, height);
  }

  private spriteAt(at: number): Sprite {
    const { trees, burnt, rock, bushes } = getSprites();
    const kind = this.terrain[at];
    if (kind === Terrain.rock) return rock;
    if (kind === Terrain.burnt) return burnt;
    if (kind === Terrain.bush) return bushes[this.levels[at] ?? 0] as Sprite;
    return trees[(at * 7) % 5 < 3 ? 0 : 1];
  }
}
