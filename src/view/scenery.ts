import { Terrain } from '../sim/index.ts';
import { CELL, type Size } from './camera.ts';
import { isSnowy, leavesOf, type Leaves } from './dress.ts';
import type { Broadleaf, Conifer } from './plants.ts';
import { getSprites, type Plant, type Sprite } from './sprites.ts';

/** Nothing that stands on the ground is taller, or reaches further to a side from its middle. */
export const STRIP = 32;
export const REACH = 16;
/** Bushes are at the back of their cells, so that animals can stand in front of them. */
export const LAYERS = [0, 1] as const;
const FEET = [8, 14] as const;
type Layer = (typeof LAYERS)[number];
const NOBODY = 255;

/** What grows how often. */
const TREES: readonly Broadleaf[] = ['oak', 'linden', 'linden', 'birch', 'oak', 'linden', 'birch'];
const EVERGREENS: readonly Conifer[] = ['spruce', 'fir', 'spruce', 'pine', 'fir'];
/** Always the same number for a cell. */
const lotOf = (at: number) => Math.imul(at + 7, 0x9e37_79b1) >>> 18;
const isBroadleaf = (at: number) => (at * 7) % 5 < 3;

/** All that stands in a row of the map with its feet on the same line. */
export interface Strip {
  /** Its place among all strips of the map, from back to front. */
  index: number;
  row: number;
  layer: Layer;
  /** The lowest row of what stands there, in pixels of the art. */
  foot: number;
}

const STANDING: readonly number[] = [Terrain.rock, Terrain.tree, Terrain.burnt, Terrain.fallen];
/** In which layer a kind of terrain stands, if it stands at all. */
function layerOf(kind: number | undefined): Layer | undefined {
  if (kind === Terrain.bush) return 0;
  return kind !== undefined && STANDING.includes(kind) ? 1 : undefined;
}

/** Trees, rocks and bushes: what stands where. Animals are drawn between their rows. */
export class Scenery {
  /** How much stands in each strip. */
  private readonly used: Uint16Array;
  /** The layer of what stands in each cell, or `NOBODY`. */
  private readonly standing: Uint8Array;
  /** How many plants and rocks reach into each cell, also from the cells around it. */
  private readonly reaching: Uint8Array;
  readonly strips: readonly Strip[];

  constructor(
    private readonly map: Size,
    private readonly terrain: Uint8Array,
    private readonly levels: Uint8Array,
    /** See `Wardrobe`. */
    private readonly dresses: Uint8Array,
  ) {
    this.used = new Uint16Array(map.height * LAYERS.length);
    this.standing = new Uint8Array(map.width * map.height).fill(NOBODY);
    this.reaching = new Uint8Array(map.width * map.height);
    this.strips = Array.from(this.used, (_, index) => {
      const row = Math.floor(index / LAYERS.length);
      const layer = LAYERS[index % LAYERS.length] as Layer;
      return { index, row, layer, foot: row * CELL + FEET[layer] };
    });
    terrain.forEach((kind, at) => {
      this.count(at, layerOf(kind), 1);
    });
  }

  private stripAt(at: number, layer: Layer): Strip {
    return this.strips[Math.floor(at / this.map.width) * LAYERS.length + layer] as Strip;
  }

  private count(at: number, layer: Layer | undefined, change: 1 | -1): void {
    if (layer === undefined) return;
    const { index } = this.stripAt(at, layer);
    this.used[index] = (this.used[index] ?? 0) + change;
    this.standing[at] = change > 0 ? layer : NOBODY;
    const { width } = this.map;
    const [x, y] = [at % width, Math.floor(at / width)];
    for (let line = Math.max(0, y - 2); line <= y; line++) {
      for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column++) {
        const cell = line * width + column;
        this.reaching[cell] = (this.reaching[cell] ?? 0) + change;
      }
    }
  }

  /** Whether something of a strip stands in a column. */
  has({ row, layer }: Strip, column: number): boolean {
    return this.standing[row * this.map.width + column] === layer;
  }

  /** Whether there is anything in a cell that could hide what is behind it. */
  isHiding(at: number): boolean {
    return this.reaching[at] !== 0;
  }

  /** The strips of a row, from back to front. */
  stripsOf(row: number): readonly Strip[] {
    return this.strips.slice(row * LAYERS.length, (row + 1) * LAYERS.length);
  }

  isSnowy(at: number): boolean {
    return isSnowy(this.dresses[at] ?? 0);
  }

  /** Where ripples go. */
  isOpenWater(at: number): boolean {
    return this.terrain[at] === Terrain.water && this.levels[at] === 0;
  }

  /** The leaves of a large tree that loses them, if there is one. */
  leavesAt(at: number): Leaves | undefined {
    if (this.terrain[at] !== Terrain.tree || this.levels[at] === 0 || !isBroadleaf(at)) {
      return undefined;
    }
    return leavesOf(this.dresses[at] ?? 0);
  }

  isEmpty({ index }: Strip): boolean {
    return this.used[index] === 0;
  }

  /** Takes over a cell that has changed, and names the strips that look different now. */
  update(at: number, before: number, changed: (strip: Strip) => void): void {
    const [old, now] = [layerOf(before), layerOf(this.terrain[at])];
    this.count(at, old, -1);
    this.count(at, now, 1);
    if (old !== undefined) changed(this.stripAt(at, old));
    if (now !== undefined && now !== old) changed(this.stripAt(at, now));
  }

  /** Names the strip of a cell that has another dress now, if something stands there. */
  dress(at: number, changed: (strip: Strip) => void): void {
    const layer = layerOf(this.terrain[at]);
    if (layer !== undefined) changed(this.stripAt(at, layer));
  }

  /** The same for the shadows right below them. */
  eachContact(
    strip: Strip,
    from: number,
    to: number,
    draw: (sprite: Sprite, left: number, top: number) => void,
  ): void {
    this.each(strip, from, to, ({ contact }, _left, _top, middle) => {
      draw(contact, Math.round(middle - contact.width / 2), strip.foot - (contact.height >> 1));
    });
  }

  /** Goes through a strip from left to right. `left` and `top` are where a plant is on the map. */
  each(
    { row, layer, foot }: Strip,
    from: number,
    to: number,
    draw: (plant: Plant, left: number, top: number, middle: number) => void,
  ): void {
    const first = row * this.map.width;
    for (let x = Math.max(0, from); x < Math.min(this.map.width, to); x++) {
      const at = first + x;
      if (this.standing[at] !== layer) continue;
      const plant = this.plantAt(at);
      // Not all in a line.
      const middle = (x + 0.5) * CELL + ((at * 13) % 5) - 2;
      draw(plant, Math.round(middle - plant.width / 2), foot + 1 - plant.height, middle);
    }
  }

  private plantAt(at: number): Plant {
    const dress = this.dresses[at] ?? 0;
    const { trees, conifers, seedlings, burnt, fallen, rocks, bushes } =
      getSprites().plants[isSnowy(dress) ? 'snowy' : 'plain'];
    const kind = this.terrain[at];
    const lot = lotOf(at);
    const pick = <T>(list: readonly T[]) => list[lot % list.length] as T;
    if (kind === Terrain.rock) return pick(rocks);
    if (kind === Terrain.burnt) return burnt;
    if (kind === Terrain.fallen) return fallen;
    if (kind === Terrain.bush) return pick(bushes)[this.levels[at] ?? 0] as Plant;
    if (this.levels[at] === 0) {
      return isBroadleaf(at) ? seedlings.broad[leavesOf(dress)] : seedlings.conifer;
    }
    return isBroadleaf(at) ? trees[pick(TREES)][leavesOf(dress)] : conifers[pick(EVERGREENS)];
  }
}
