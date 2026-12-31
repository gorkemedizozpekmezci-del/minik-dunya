import { CELL } from './camera.ts';
import type { Leaves } from './dress.ts';
import type { Bounds } from './ground.ts';

/** Puts a small box onto the map, in pixels of the art. */
export type Fill = (color: string, x: number, y: number, width: number, height: number) => void;

/** Always the same number from 0 to 1 for a cell. */
export const chance = (at: number, which: number) =>
  (Math.imul((at + 1) * 131 + which * 7919, 0x9e37_79b1) >>> 16) / 65_536;

const WINGS = ['#fbd45f', '#f7f3ff', '#f2925e', '#a9bdf7'] as const;
/** One butterfly at most for so many cells along each side. */
const REALM = 6;

/** Butterflies above flowers. Each one stays around its own place. */
export function drawButterflies(
  { x0, x1, y0, y1 }: Bounds,
  width: number,
  beat: number,
  isHome: (at: number) => boolean,
  fill: Fill,
): void {
  for (let row = Math.floor(y0 / REALM); row * REALM < y1; row++) {
    for (let column = Math.floor(x0 / REALM); column * REALM < x1; column++) {
      const realm = row * REALM * width + column * REALM;
      const cellX = column * REALM + Math.floor(chance(realm, 1) * REALM);
      const cellY = row * REALM + Math.floor(chance(realm, 2) * REALM);
      if (cellX >= width || chance(realm, 3) > 0.6 || !isHome(cellY * width + cellX)) continue;
      const turn = beat * 0.5 + chance(realm, 4) * 40;
      const x = cellX * CELL + 8 + Math.sin(turn) * 26 + Math.sin(turn * 2.3) * 9;
      const y = cellY * CELL + Math.cos(turn * 0.8) * 16 + Math.sin(turn * 3.1) * 5;
      const color = WINGS[Math.floor(chance(realm, 5) * WINGS.length)] ?? WINGS[0];
      const open = Math.floor(beat * 6 + chance(realm, 6) * 2) % 2 === 0;
      if (open) {
        fill(color, x - 2, y - 1, 2, 2);
        fill(color, x + 1, y - 1, 2, 2);
      } else fill(color, x - 1, y - 2, 2, 2);
      fill('#3a3030', x, y - 1, 1, 2);
    }
  }
}

const FALLING: Partial<Record<Leaves, string>> = { golden: '#edc04f', red: '#d9683a' };
const SEED = '#fffdf0';
/** More of them would not be nicer. */
const MAX_LEAVES = 160;

/**
 * Leaves that fall in autumn, and seeds that fly in spring. `side` is how strongly the wind blows to
 * the right.
 */
export function drawFalling(
  { x0, x1, y0, y1 }: Bounds,
  width: number,
  beat: number,
  side: number,
  seeds: boolean,
  leavesAt: (at: number) => Leaves | undefined,
  fill: Fill,
): void {
  let count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const at = y * width + x;
      const lot = chance(at, 7);
      if (lot > 0.22) continue;
      const leaves = leavesAt(at);
      const color = leaves && (leaves === 'green' && seeds ? SEED : FALLING[leaves]);
      if (!color || ++count > MAX_LEAVES) continue;
      const way = (beat / (4 + lot * 12) + chance(at, 8)) % 1;
      const [left, foot] = [(x + 0.2 + chance(at, 9) * 0.6) * CELL, (y + 0.9) * CELL];
      if (color === SEED) {
        const drift = (side * 26 + 10) * way;
        fill(color, left + drift, foot - 14 - way * 12 + Math.sin(way * 14) * 2, 1, 1);
      } else {
        // It rocks from side to side, and lies still for a while.
        const fallen = Math.min(1, way * 1.25);
        const rock = Math.sin(fallen * 12 + lot * 30) * 4 * (1 - fallen * 0.5);
        fill(color, left + rock + side * 14 * fallen, foot - 15 + fallen * 16, 2, 1);
      }
    }
  }
}

/** Warm lights in summer nights. They drift slowly and never flicker. */
export function drawFireflies(
  { x0, x1, y0, y1 }: Bounds,
  width: number,
  beat: number,
  isHome: (at: number) => boolean,
  fill: Fill,
): void {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const at = y * width + x;
      if (chance(at, 10) > 0.03 || !isHome(at)) continue;
      const turn = beat * 0.35 + chance(at, 11) * 40;
      const left = x * CELL + 8 + Math.sin(turn) * 12 + Math.sin(turn * 2.7) * 4;
      const top = y * CELL + 4 + Math.cos(turn * 1.3) * 8;
      fill('#b9b34f', left - 1, top, 3, 1);
      fill('#b9b34f', left, top - 1, 1, 3);
      fill('#fff3a0', left, top, 1, 1);
    }
  }
}
