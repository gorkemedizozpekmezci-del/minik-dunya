import { describe, expect, it } from 'vitest';
import type { DisasterView } from '../live/frame.ts';
import { CELL } from './camera.ts';
import type { Painter } from './painter.ts';
import type { Sprite, Sprites } from './sprites.ts';
import { Turmoil, glowAt } from './turmoil.ts';

const map = { width: 40, height: 30 };
const sprite = (width: number): Sprite => ({
  x: 0,
  y: 0,
  width,
  height: width,
  sway: 0,
  mirrored: false,
});
const [smoke, light, bolt] = [sprite(8), sprite(110), sprite(26)];
const funnel = [10, 20, 30].map(sprite);
const create = () => new Turmoil(map, { smoke, light, bolt, funnel } as unknown as Sprites);

/** Keeps in mind what was drawn. */
function createPainter() {
  const stamps: { sprite: Sprite; x: number; y: number; alpha: number }[] = [];
  const rings: number[] = [];
  let fills = 0;
  const painter = {
    stamp: (sprite: Sprite, x: number, y: number, alpha = 1) =>
      stamps.push({ sprite, x, y, alpha }),
    ring: (_color: string, _x: number, _y: number, radius: number) => rings.push(radius),
    fill: () => fills++,
  } as unknown as Painter;
  return { painter, stamps, rings, fills: () => fills };
}

const view = (changes: Partial<DisasterView>): DisasterView => ({
  kind: 'storm',
  at: 0,
  since: 0,
  until: 600,
  mark: 0,
  struck: -1,
  ...changes,
});

describe('lightning', () => {
  it('is a light that comes and goes softly, once', () => {
    const steps = Array.from({ length: 121 }, (_, image) => glowAt(image / 60));
    expect(Math.max(...steps)).toBeCloseTo(1, 2);
    expect([steps[0], steps.at(-1)]).toEqual([0, 0]);
    let turns = 0;
    steps.forEach((value, index) => {
      const [before = 0, next = 0] = [steps[index - 1], steps[index + 1]];
      expect(Math.abs(value - before)).toBeLessThan(0.06);
      if (value > before && value >= next) turns++;
    });
    expect(turns).toBe(1);
  });

  it('is never brighter than one bolt, however many there are', () => {
    const turmoil = create();
    /** When a light begins, in images. */
    const starts: number[] = [];
    let dark = true;
    for (let image = 0; image < 600; image++) {
      // At the highest speed, with a bolt every five ticks.
      const struck = Math.floor(image / 6) * 5;
      turmoil.fade(view({ struck, mark: struck % 100 }), 1 / 60, true);
      const { painter, stamps } = createPainter();
      turmoil.drawBolt(painter, true);
      const lights = stamps.filter(({ sprite }) => sprite === light);
      expect(lights.length).toBeLessThanOrEqual(1);
      const alpha = lights[0]?.alpha ?? 0;
      expect(alpha).toBeLessThanOrEqual(0.6);
      if (alpha > 0 && dark) starts.push(image);
      dark = alpha === 0;
    }
    // Less than one in a second.
    expect(starts.length).toBeGreaterThan(5);
    expect(starts.length).toBeLessThanOrEqual(10);
  });

  it('is only a weak light for those who prefer less motion', () => {
    const turmoil = create();
    turmoil.fade(view({ struck: 5, mark: 45 }), 0.1, false);
    turmoil.fade(view({ struck: 5, mark: 45 }), 0.55, false);
    const { painter, stamps } = createPainter();
    turmoil.drawBolt(painter, false);
    expect(stamps.map(({ sprite }) => sprite)).toEqual([light]);
    expect(stamps[0]).toMatchObject({ x: 5.5 * CELL });
    expect(stamps[0]?.alpha).toBeLessThanOrEqual(0.3);
  });

  it('is shown again in the next storm, and never without one', () => {
    const turmoil = create();
    expect(turmoil.fade(null, 0.1, true)).toBe(true);
    for (let i = 0; i < 20; i++) turmoil.fade(null, 0.1, true);
    expect(turmoil.fade(null, 0.1, true)).toBe(false);
    for (const struck of [500, 100]) {
      turmoil.fade(view({ struck }), 0.1, true);
      turmoil.fade(view({ struck }), 0.5, true);
      const { painter, stamps } = createPainter();
      turmoil.drawBolt(painter, true);
      expect(stamps).toHaveLength(2);
      for (let i = 0; i < 20; i++) turmoil.fade(null, 0.1, true);
    }
  });
});

describe('a tornado', () => {
  const tornado = (at: number) => view({ kind: 'tornado', at });

  it('grows, follows its way without jumps, and goes', () => {
    const turmoil = create();
    const foot = () => {
      const { painter, stamps } = createPainter();
      turmoil.drawTornado(painter, 0, true);
      return stamps.find(({ sprite }) => sprite === funnel[0]);
    };
    expect(foot()).toBeUndefined();
    turmoil.fade(tornado(205), 1 / 60, true);
    const first = foot();
    expect(first?.alpha).toBeLessThan(0.1);
    let before = first?.x ?? 0;
    for (let image = 0; image < 240; image++) {
      // One cell further every 36 images.
      turmoil.fade(tornado(205 + Math.floor(image / 36)), 1 / 60, true);
      const x = foot()?.x ?? 0;
      expect(Math.abs(x - before)).toBeLessThan(2);
      before = x;
    }
    expect(before).toBeGreaterThan(9 * CELL);
    expect(foot()?.alpha).toBeGreaterThan(0.8);
    for (let image = 0; image < 120; image++) turmoil.fade(null, 1 / 60, true);
    expect(foot()).toBeUndefined();
  });

  it('is calm for those who prefer less motion: no debris, and it does not sway', () => {
    const turmoil = create();
    turmoil.fade(tornado(205), 1 / 60, false);
    const pictures = [0, 0.7, 3.1].map((beat) => {
      const { painter, stamps, fills } = createPainter();
      turmoil.drawTornado(painter, beat, false);
      expect(fills()).toBe(0);
      return stamps;
    });
    expect(pictures[0]?.length).toBeGreaterThan(funnel.length);
    expect(pictures[1]).toEqual(pictures[0]);
    expect(pictures[2]).toEqual(pictures[0]);
    const { painter, fills } = createPainter();
    turmoil.drawTornado(painter, 1, true);
    expect(fills()).toBeGreaterThan(10);
  });
});

describe('a quake', () => {
  const quake = view({ kind: 'quake', at: 205, since: 100, until: 160 });

  it('shakes the map a little, softly at first and at the end', () => {
    const turmoil = create();
    const far = (time: number) =>
      Math.max(
        ...Array.from({ length: 60 }, (_, image) => {
          const [x, y] = turmoil.shake(time, image / 60);
          return Math.hypot(x, y);
        }),
      );
    expect(far(130)).toBeCloseTo(0);
    turmoil.fade(quake, 0.1, true);
    expect(far(100)).toBeCloseTo(0);
    expect(far(160)).toBeCloseTo(0);
    expect(far(130)).toBeGreaterThan(1);
    expect(far(130)).toBeLessThan(3);
  });

  it('has waves and dust, or a single still ring', () => {
    const turmoil = create();
    const draw = (time: number, beat: number, lively: boolean) => {
      const painted = createPainter();
      turmoil.drawQuake(painted.painter, time, beat, 3, lively);
      return painted;
    };
    expect(draw(130, 0, true).rings).toEqual([]);
    turmoil.fade(quake, 0.1, true);
    expect(draw(130, 0.2, true).rings.length).toBeGreaterThan(1);
    expect(draw(130, 0.2, true).stamps.length).toBeGreaterThan(5);
    const calm = [draw(110, 0.2, false), draw(140, 1.7, false)];
    expect(calm[0]?.rings).toHaveLength(1);
    expect(calm[1]?.rings).toEqual(calm[0]?.rings);
    expect(calm[0]?.stamps).toEqual([]);
  });
});
