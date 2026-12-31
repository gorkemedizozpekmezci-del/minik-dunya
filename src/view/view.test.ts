import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { emptyView } from '../live/frame.ts';
import {
  CELL,
  MAX_ZOOM,
  limitCamera,
  minZoom,
  nextZoom,
  snapZoom,
  toMap,
  zoomAt,
} from './camera.ts';
import { placeAnimal, type Motion } from './motion.ts';
import { cellsBetween, neighborCell, outline } from './brush.ts';
import { STRIP } from './scenery.ts';
import { DRAWINGS } from './sprites.ts';

const map = { width: 96, height: 60 };
const anyScreen = fc.record({
  width: fc.integer({ min: 200, max: 4000 }),
  height: fc.integer({ min: 200, max: 2500 }),
});
const anyCamera = fc.record({
  x: fc.integer({ min: -5000, max: 5000 }),
  y: fc.integer({ min: -5000, max: 5000 }),
  zoom: fc.double({ min: 0.01, max: 50, noNaN: true }),
});

describe('the camera', () => {
  it('never shows anything beyond the map', async () => {
    await fc.assert(
      fc.property(anyScreen, anyCamera, (screen, wanted) => {
        const camera = limitCamera(wanted, screen, map);
        const first = toMap(camera, screen, 0, 0);
        const last = toMap(camera, screen, screen.width, screen.height);
        expect(Math.min(first.x, first.y)).toBeGreaterThan(-0.001);
        expect(last.x).toBeLessThan(map.width * CELL + 0.001);
        expect(last.y).toBeLessThan(map.height * CELL + 0.001);
        expect(camera.zoom).toBeLessThanOrEqual(MAX_ZOOM);
      }),
    );
  });

  it('keeps what is under the pointer while it zooms', () => {
    const screen = { width: 800, height: 600 };
    const camera = { x: 500, y: 400, zoom: 2 };
    const before = toMap(camera, screen, 100, 550);
    const after = toMap(zoomAt(camera, screen, 100, 550, 5), screen, 100, 550);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('zooms in sharp steps from the whole map to the closest look, and back', () => {
    for (const ratio of [1, 1.25, 1.5, 2, 3]) {
      const smallest = minZoom({ width: 1280, height: 800 }, map);
      let zoom = smallest;
      const steps = [zoom];
      for (let i = 0; i < 10; i++) {
        zoom = nextZoom(zoom, 1, smallest, ratio);
        if (zoom !== steps.at(-1)) steps.push(zoom);
      }
      expect(steps.at(-1)).toBeGreaterThan(MAX_ZOOM - 0.5);
      for (const step of steps.slice(1)) {
        expect(step * ratio).toBeCloseTo(Math.round(step * ratio));
        expect(snapZoom(step, ratio)).toBeCloseTo(step);
      }
      for (let i = 0; i < 10; i++) zoom = nextZoom(zoom, -1, smallest, ratio);
      expect(zoom).toBe(smallest);
    }
  });
});

describe('an animal on the way', () => {
  const place = (time: number, changes = {}): Motion =>
    placeAnimal(
      { ...emptyView(), id: 3, from: 10, at: 107, since: 5, until: 10, ...changes },
      time,
      map.width,
      { x: 0, y: 0, moving: false, progress: 0 },
    );

  it('moves smoothly from one cell to the next', () => {
    const [start, middle, end] = [place(5), place(7.5), place(10)];
    expect(end.x - start.x).toBe(CELL);
    expect(end.y - start.y).toBe(CELL);
    expect(middle.x).toBe((start.x + end.x) / 2);
    expect([start.moving, middle.moving, end.moving]).toEqual([true, true, false]);
    expect(middle.progress).toBe(0.5);
  });

  it('does not leave its step before or after it', () => {
    expect(place(2)).toMatchObject({ x: place(5).x, progress: 0 });
    expect(place(99)).toMatchObject({ x: place(10).x, progress: 1 });
    expect(place(7, { from: 107 })).toMatchObject({ moving: false, progress: 0 });
  });

  it('stays inside its cell, wherever it stands in it', () => {
    for (let id = 1; id < 200; id++) {
      const { x, y } = place(10, { id });
      expect(Math.floor(x / CELL)).toBe(107 % 96);
      expect(Math.floor(y / CELL)).toBe(1);
    }
  });
});

describe('a brush', () => {
  const cell = (x: number, y: number) => y * map.width + x;

  it('leaves no gaps, however fast it moves', () => {
    for (const [dx, dy] of [
      [9, 0],
      [0, -7],
      [8, 5],
      [-3, 11],
    ] as const) {
      const from = cell(20, 20);
      const cells = [from, ...cellsBetween(map, from, cell(20 + dx, 20 + dy))];
      expect(cells.at(-1)).toBe(cell(20 + dx, 20 + dy));
      expect(cells).toHaveLength(Math.max(Math.abs(dx), Math.abs(dy)) + 1);
      cells.slice(1).forEach((at, index) => {
        const before = cells[index] ?? 0;
        expect(Math.abs((at % map.width) - (before % map.width))).toBeLessThanOrEqual(1);
        expect(Math.abs(Math.floor(at / map.width) - Math.floor(before / map.width))).toBeLessThan(
          2,
        );
      });
    }
    expect(cellsBetween(map, 5, 5)).toEqual([]);
  });

  it('stays on the map', () => {
    expect(neighborCell(map, cell(3, 3), 1, -1)).toBe(cell(4, 2));
    expect(neighborCell(map, cell(0, 0), -1, -1)).toBe(cell(0, 0));
    expect(neighborCell(map, cell(95, 59), 1, 1)).toBe(cell(95, 59));
  });

  it('has a border around all of its cells, also at the edge of the map', () => {
    expect(outline(map, [cell(4, 4)])).toHaveLength(4);
    expect(outline(map, [cell(4, 4), cell(5, 4)])).toHaveLength(6);
    expect(outline(map, [cell(95, 4), cell(0, 5)])).toHaveLength(8);
  });
});

describe('the drawings', () => {
  it('of what stands on a cell fit into a strip, and bushes into a cell', () => {
    const sizeOf = (name: string) => {
      const drawing = DRAWINGS.find((one) => one.name === name)?.drawing ?? [];
      return { width: drawing[0]?.length, height: drawing.length };
    };
    const standing = DRAWINGS.filter(({ name }) => /^(bare )?tree|^bush|^rock|stump/.test(name));
    expect(standing.length).toBeGreaterThan(13);
    for (const { name } of standing) {
      // One more row for the shadow.
      expect(sizeOf(name).height).toBeLessThan(STRIP);
      // The plain painter only cleans the cells beside it. The wind and the nudge need some room.
      expect(sizeOf(name).width).toBeLessThanOrEqual(3 * CELL - 4);
    }
    // A flame must not get brighter or darker while it moves.
    const lit = (name: string) =>
      DRAWINGS.find((one) => one.name === name)
        ?.drawing.join('')
        .replaceAll('.', '').length ?? 0;
    expect(Math.abs(lit('flame 0') - lit('flame 1')) / lit('flame 0')).toBeLessThan(0.1);
    // They are moved by up to two pixels to each side.
    for (const name of ['bush 0', 'bush 1']) {
      expect(sizeOf(name).width).toBeLessThanOrEqual(CELL - 4);
    }
  });

  it.each(DRAWINGS)('$name has only colors of its palette, in even rows', (one) => {
    const letters = new Set(one.drawing.join('').replaceAll('.', ''));
    for (const letter of letters) expect(Object.keys(one.palette)).toContain(letter);
    expect(new Set(one.drawing.map((row) => row.length)).size).toBe(1);
  });
});
