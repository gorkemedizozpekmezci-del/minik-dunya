import { Terrain } from '../sim/index.ts';
import { CELL, type Size } from './camera.ts';
import { isSnowy, leavesOf, type Leaves } from './dress.ts';
import type { Broadleaf, Conifer } from './plants.ts';
import { getSprites, type Sprite } from './sprites.ts';

/** As tall as the tallest tree with its shadow. */
export const STRIP = 26;
/** Bushes are at the back of their cells, so that animals can stand in front of them. */
export const LAYERS = [0, 1] as const;
const FEET = [0.5, 0.9] as const;
type Layer = (typeof LAYERS)[number];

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
  /** Where the feet are, in pixels of the art. */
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
  readonly strips: readonly Strip[];

  constructor(
    private readonly map: Size,
    private readonly terrain: Uint8Array,
    private readonly levels: Uint8Array,
    /** See `Wardrobe`. */
    private readonly dresses: Uint8Array,
  ) {
    this.used = new Uint16Array(map.height * LAYERS.length);
    this.strips = Array.from(this.used, (_, index) => {
      const row = Math.floor(index / LAYERS.length);
      const layer = LAYERS[index % LAYERS.length] as Layer;
      return { index, row, layer, foot: (row + FEET[layer]) * CELL };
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

  /** Goes through a strip from left to right. `left` and `top` are where a sprite is on the map. */
  each(
    { row, layer, foot }: Strip,
    from: number,
    to: number,
    draw: (sprite: Sprite, left: number, top: number) => void,
  ): void {
    const first = row * this.map.width;
    for (let x = Math.max(0, from); x < Math.min(this.map.width, to); x++) {
      const at = first + x;
      if (layerOf(this.terrain[at]) !== layer) continue;
      const sprite = this.spriteAt(at);
      // Not all in a line.
      const nudge = ((at * 13) % 5) - 2;
      draw(
        sprite,
        Math.round((x + 0.5) * CELL + nudge - sprite.width / 2),
        foot + 2 - sprite.height,
      );
    }
  }

  private spriteAt(at: number): Sprite {
    const dress = this.dresses[at] ?? 0;
    const { trees, conifers, seedlings, burnt, fallen, rocks, bushes } =
      getSprites().plants[isSnowy(dress) ? 'snowy' : 'plain'];
    const kind = this.terrain[at];
    const lot = lotOf(at);
    const pick = <T>(list: readonly T[]) => list[lot % list.length] as T;
    if (kind === Terrain.rock) return pick(rocks);
    if (kind === Terrain.burnt) return burnt;
    if (kind === Terrain.fallen) return fallen;
    if (kind === Terrain.bush) return pick(bushes)[this.levels[at] ?? 0] as Sprite;
    if (this.levels[at] === 0) {
      return isBroadleaf(at) ? seedlings.broad[leavesOf(dress)] : seedlings.conifer;
    }
    return isBroadleaf(at) ? trees[pick(TREES)][leavesOf(dress)] : conifers[pick(EVERGREENS)];
  }
}
