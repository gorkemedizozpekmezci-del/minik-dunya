import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PLANT_LEVELS } from '../live/frame.ts';
import { TERRAIN_KINDS, Terrain } from '../sim/index.ts';
import { CELL } from './camera.ts';
import { CHUNK, Ground, INKS, inkOf, type Bounds, type PutGround } from './ground.ts';

// Two parts and a bit, in both directions.
const map = { width: CHUNK * 2 + 3, height: CHUNK + 5 };
const cells = map.width * map.height;
const all: Bounds = { x0: 0, x1: map.width, y0: 0, y1: map.height };

/** Puts the ground together again. */
function createCanvas() {
  const width = map.width * CELL;
  const inks = new Uint8Array(width * map.height * CELL).fill(255);
  const put: PutGround = (x, y, wide, high, piece) => {
    for (let line = 0; line < high * CELL; line++) {
      const from = line * wide * CELL;
      inks.set(piece.subarray(from, from + wide * CELL), (y * CELL + line) * width + x * CELL);
    }
  };
  return { inks, put };
}

const anyKinds = fc.uint8Array({ minLength: cells, maxLength: cells, max: TERRAIN_KINDS - 1 });
const anyLevels = fc.uint8Array({ minLength: cells, maxLength: cells, max: PLANT_LEVELS - 1 });
const anyDresses = fc.uint8Array({ minLength: cells, maxLength: cells, max: 1 });
const plain = new Uint8Array(cells);
const anyChanges = fc.array(
  fc.record({
    at: fc.nat(cells - 1),
    kind: fc.nat(TERRAIN_KINDS - 1),
    level: fc.nat(PLANT_LEVELS - 1),
    snowy: fc.boolean(),
    wet: fc.boolean(),
    depth: fc.nat(3),
  }),
  { maxLength: 40 },
);

describe('the ground', () => {
  it('has a color everywhere', async () => {
    await fc.assert(
      fc.property(anyKinds, anyLevels, anyDresses, (terrain, levels, dresses) => {
        const { inks, put } = createCanvas();
        new Ground(map, terrain, levels, dresses).paint(all, put);
        expect(inks.every((ink) => ink < INKS.length)).toBe(true);
      }),
      { numRuns: 20 },
    );
  });

  it('looks the same whether it is painted at once or bit by bit', async () => {
    await fc.assert(
      fc.property(anyKinds, anyLevels, anyChanges, (terrain, levels, changes) => {
        const dresses = new Uint8Array(cells);
        const ground = new Ground(map, terrain, levels, dresses);
        const { inks, put } = createCanvas();
        ground.paint(all, put);
        const last = new Map<number, { wet: boolean; depth: number }>();
        for (const { at, kind, level, snowy, wet, depth } of changes) {
          const before = terrain[at];
          terrain[at] = kind;
          levels[at] = level;
          ground.update(at, kind !== before);
          dresses[at] = snowy ? 1 : 0;
          ground.dress(at);
          ground.flood(at, wet);
          ground.crack(at, depth);
          last.set(at, { wet, depth });
        }
        do ground.paint(all, put);
        while (ground.waiting);

        const fresh = createCanvas();
        const other = new Ground(map, terrain, levels, dresses);
        for (const [at, { wet, depth }] of last) {
          other.flood(at, wet);
          other.crack(at, depth);
        }
        other.paint(all, fresh.put);
        expect(inks).toEqual(fresh.inks);
        // Someone else can take over at any time.
        const next = createCanvas();
        ground.forget();
        ground.paint(all, next.put);
        expect(next.inks).toEqual(fresh.inks);
      }),
      { numRuns: 20 },
    );
  });

  it('is only painted where someone looks', () => {
    const ground = new Ground(map, new Uint8Array(cells), new Uint8Array(cells), plain);
    const { inks, put } = createCanvas();
    ground.paint({ x0: 0, x1: 2, y0: 0, y1: 2 }, put);
    const inside = CHUNK * CELL;
    expect(inks[inside - 1]).not.toBe(255);
    expect(inks[inside]).toBe(255);
  });

  it('is put again part by part when its colors have changed', () => {
    const ground = new Ground(map, new Uint8Array(cells), new Uint8Array(cells), plain);
    const { put } = createCanvas();
    ground.paint(all, put);
    ground.recolor();
    let pieces = 0;
    let images = 0;
    do {
      ground.paint(all, (_x, _y, width, height) => {
        pieces += width * height;
      });
      images++;
    } while (ground.waiting);
    expect(pieces).toBe(cells);
    expect(images).toBeGreaterThan(1);
  });

  it('is below a flood for a while, and has cracks that close', () => {
    const terrain = new Uint8Array(cells).fill(Terrain.meadow);
    const ground = new Ground(map, terrain, new Uint8Array(cells), plain);
    const { inks, put } = createCanvas();
    const at = 5 * map.width + 5;
    /** How much of a cell has a color. */
    const share = (name: Parameters<typeof inkOf>[0]) => {
      ground.paint(all, put);
      let found = 0;
      for (let y = 0; y < CELL; y++) {
        const from = (5 * CELL + y) * map.width * CELL + 5 * CELL;
        for (const ink of inks.subarray(from, from + CELL)) if (ink === inkOf(name)) found++;
      }
      return found / CELL ** 2;
    };
    expect(share('flood')).toBe(0);
    // One cell has round corners.
    ground.flood(at, true);
    expect(share('flood')).toBeGreaterThan(0.5);
    ground.flood(at, false);
    expect(share('flood')).toBe(0);
    const open = [3, 2, 1, 0].map((depth) => {
      ground.crack(at, depth);
      return share('fissure');
    });
    expect(open).toEqual(open.toSorted((a, b) => b - a));
    expect(new Set(open).size).toBe(4);
    expect(open.at(-1)).toBe(0);
  });

  it('stays black after a fire until something grows', () => {
    const terrain = new Uint8Array(cells).fill(Terrain.meadow);
    const levels = new Uint8Array(cells);
    const ground = new Ground(map, terrain, levels, plain);
    const { inks, put } = createCanvas();
    ground.paint(all, put);
    // The corner of a cell in the middle of the first part.
    const at = 5 * map.width + 5;
    const corner = 5 * CELL * map.width * CELL + 5 * CELL;
    const inkAt = () => {
      ground.paint(all, put);
      const own = inks.subarray(corner, corner + CELL);
      return Math.max(...own);
    };
    const bare = inkAt();
    ground.char(at);
    expect(inkAt()).toBeGreaterThan(bare);
    levels[at] = 1;
    ground.update(at, false);
    expect(inkAt()).toBeLessThanOrEqual(1);
  });
});
