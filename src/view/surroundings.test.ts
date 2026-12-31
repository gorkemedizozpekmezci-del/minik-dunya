import { describe, expect, it } from 'vitest';
import { emptyView, frameLength, writeFrame } from '../live/frame.ts';
import { TICKS_PER_DAY, Terrain, type World } from '../sim/index.ts';
import { at, makeEmpty } from '../sim/testing.ts';
import { addAnimal } from '../sim/world.ts';
import { CELL, type Camera } from './camera.ts';
import { lookAround } from './surroundings.ts';

/** 20 cells wide and 10 cells high, at zoom 1. */
const screen = { width: 20 * CELL, height: 10 * CELL };
const over = (x: number, y: number, zoom = 1): Camera => ({ x: x * CELL, y: y * CELL, zoom });

/** The small map has a pond from (28, 17) to (35, 22). */
function look(world: World, camera: Camera, alwaysDay = false) {
  const frame = new Int32Array(frameLength(world));
  writeFrame(frame, world, new Uint16Array(world.terrain.length));
  const fires = [[...world.fire.keys()].filter((cell) => (world.fire[cell] ?? 0) > 0)];
  const land = {
    map: world,
    terrain: world.terrain,
    isOpenWater: (cell: number) => world.terrain[cell] === Terrain.water && world.ice[cell] === 0,
    isFlooded: (cell: number) => (world.flood[cell] ?? 0) > 0,
    fires,
  };
  return lookAround(land, frame, camera, screen, alwaysDay, emptyView());
}

describe('what is around', () => {
  it('knows the ground on the screen, and at which side it is', () => {
    const world = makeEmpty();
    const { water, meadow, trees } = look(world, over(24, 20));
    // 6 of 20 columns and 6 of 10 rows.
    expect(water.share).toBeCloseTo(0.18);
    expect(water.side).toBeCloseTo(0.7);
    expect(meadow.share).toBeCloseTo(0.82);
    expect(trees).toEqual({ share: 0, side: 0 });
    expect(look(world, over(10, 8)).water.share).toBe(0);
    expect(look(world, over(40, 20)).water.side).toBeLessThan(-0.5);
  });

  it('does not hear water below ice, but a flood', () => {
    const world = makeEmpty();
    world.ice.fill(1);
    expect(look(world, over(32, 20)).water.share).toBe(0);
    world.flood[at(32, 20)] = 1;
    expect(look(world, over(32, 20)).water.share).toBeCloseTo(1 / 200);
  });

  it('gets less from high above, where it does not look at every cell', () => {
    const world = makeEmpty();
    expect(look(world, over(32, 20)).near).toBe(1);
    const far = look(world, over(32, 20, 0.25));
    expect(far.near).toBeLessThan(0.5);
    expect(look(world, over(32, 20, 0.1)).near).toBe(0);
    // The pond is 48 of 2560 cells.
    expect(far.water.share).toBeGreaterThan(0.01);
    expect(far.water.share).toBeLessThan(0.03);
  });

  it('counts each fire on the screen', () => {
    const world = makeEmpty();
    for (const cell of [at(12, 10), at(14, 10), at(50, 30)]) world.fire[cell] = 5;
    const { fire } = look(world, over(10, 10));
    expect(fire.share).toBe(2);
    expect(fire.side).toBeCloseTo(0.35);
  });

  it('hears the closest one of each species that is awake and on the screen', () => {
    const world = makeEmpty();
    addAnimal(world, 'rabbit', at(5, 10));
    addAnimal(world, 'rabbit', at(12, 10));
    addAnimal(world, 'fox', at(50, 30));
    const sleeper = addAnimal(world, 'boar', at(10, 11));
    sleeper.activity = 'rest';
    const { animals } = look(world, over(10, 10));
    expect([...animals.keys()]).toEqual(['rabbit']);
    expect(animals.get('rabbit')?.side).toBeCloseTo(0.25);
    expect(animals.get('rabbit')?.distance).toBeLessThan(0.3);
  });

  it('knows the night, unless the user leaves it out', () => {
    const world = makeEmpty();
    world.tick = TICKS_PER_DAY * 0.8;
    expect(look(world, over(10, 10)).dark).toBe(1);
    expect(look(world, over(10, 10), true).dark).toBe(0);
  });

  it('knows where a disaster is, if it is at a place', () => {
    const world = makeEmpty();
    const disaster = { since: 0, until: 100, mark: at(20, 10), marked: 7, passed: 0, count: 1 };
    world.disaster = { ...disaster, kind: 'tornado', at: at(30, 10) };
    expect(look(world, over(10, 10)).disaster?.side).toBeCloseTo(2.05);
    expect(look(world, over(10, 10)).lightning).toBeNull();
    world.disaster = { ...disaster, kind: 'storm', at: at(30, 10) };
    const { disaster: storm, lightning } = look(world, over(10, 10));
    expect(storm).toEqual({ kind: 'storm', side: 0, distance: 0 });
    expect(lightning?.tick).toBe(7);
    expect(lightning?.side).toBeCloseTo(1.05);
    expect(look(makeEmpty(), over(10, 10)).disaster).toBeNull();
  });
});
