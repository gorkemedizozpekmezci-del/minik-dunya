import { TICKS_PER_SEASON, TICKS_PER_YEAR, Terrain, snowLine } from '../sim/index.ts';
import type { Size } from './camera.ts';

/** What a tree with leaves wears. */
export const LEAVES = ['green', 'golden', 'red', 'bare'] as const;
export type Leaves = (typeof LEAVES)[number];

const SNOWY = 1;
export const isSnowy = (dress: number) => (dress & SNOWY) !== 0;
export const leavesOf = (dress: number) => LEAVES[dress >> 1] as Leaves;

const AUTUMN = 2 * TICKS_PER_SEASON;
const YEAR = TICKS_PER_YEAR;

/** Trees do not change together. Each one has its own time, from 0 to 1. */
const turnOf = (at: number) => (Math.imul(at + 1, 0x9e37_79b1) >>> 16) / 65_536;

function leavesAt(at: number, tick: number): Leaves {
  const time = tick % YEAR;
  const turn = turnOf(at);
  if (time < AUTUMN + turn * 1000 || time >= YEAR - turn * 700) return 'green';
  if (time >= AUTUMN + 1700 + turn * 700) return 'bare';
  return at % 3 === 0 ? 'red' : 'golden';
}

/** What the time of the year does to each cell: snow on it, and the leaves of the trees. */
export class Wardrobe {
  readonly dresses: Uint8Array;
  private readonly lines: Uint16Array;

  constructor({ width, height }: Size) {
    this.dresses = new Uint8Array(width * height);
    this.lines = Uint16Array.from(this.dresses, (_, at) => snowLine(at, width));
  }

  /** Names every cell that has changed. */
  update(
    terrain: Uint8Array,
    tick: number,
    snow: number,
    changed: (at: number, before: number) => void,
  ): void {
    const { dresses, lines } = this;
    for (let at = 0; at < dresses.length; at++) {
      const kind = terrain[at];
      // Snow melts on the water.
      const snowy = kind !== Terrain.water && snow > (lines[at] ?? 0) ? SNOWY : 0;
      const leaves = kind === Terrain.tree ? LEAVES.indexOf(leavesAt(at, tick)) : 0;
      const dress = snowy | (leaves << 1);
      const before = dresses[at] ?? 0;
      if (dress === before) continue;
      dresses[at] = dress;
      changed(at, before);
    }
  }
}
