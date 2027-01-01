import { describe, expect, it } from 'vitest';
import {
  SPECIES,
  Terrain,
  WORLD_SIZES,
  countAnimals,
  createWorld,
  stepWorld,
} from '../sim/index.ts';
import { findFaults } from '../sim/testing.ts';
import { NEW_WORLDS, WORLD_IDS, readyWorld, type WorldId } from './index.ts';

const isEmpty = (id: WorldId) => id === 'empty' || id === 'plain';
const shares = (id: WorldId) => {
  const { terrain } = readyWorld(id, 1);
  return (kind: keyof typeof Terrain) =>
    terrain.filter((other) => other === Terrain[kind]).length / terrain.length;
};

describe('the ready-made worlds', () => {
  it.each(WORLD_IDS)('%s is the same map with other animals for every seed', (id) => {
    const [one, two] = [readyWorld(id, 1), readyWorld(id, 2)];
    expect(one.terrain).toEqual(two.terrain);
    const [first, second] = [createWorld(one), createWorld(two)];
    expect(countAnimals(first)).toEqual(one.animals);
    if (!isEmpty(id)) expect(first.animals).not.toEqual(second.animals);
    for (let i = 0; i < 50; i++) stepWorld(first);
    expect(findFaults(first)).toEqual([]);
  });

  it.each([
    ['lakeside', 'forest', 'islands', 'empty', 'valley', 'wilderness'],
    ['lakes', 'woods', 'isles', 'plain', 'dale', 'wilds'],
  ] as const)('look like their names: %s and others', (...ids) => {
    const [lakes, woods, isles, plain, ...others] = ids.map(shares);
    expect(lakes?.('meadow')).toBeGreaterThan(0.6);
    expect(lakes?.('water')).toBeGreaterThan(0.1);
    expect(woods?.('tree')).toBeGreaterThan(2 * (lakes?.('tree') ?? 0));
    expect(woods?.('bush')).toBeGreaterThan(lakes?.('bush') ?? 0);
    expect(isles?.('water')).toBeGreaterThan(0.25);
    expect(isles?.('meadow')).toBeGreaterThan(0.3);
    expect(plain?.('meadow')).toBeGreaterThan(0.95);
    expect(plain?.('water')).toBeGreaterThan(0);
    for (const world of others) {
      expect(world('water')).toBeGreaterThan(0.08);
      expect(world('meadow')).toBeGreaterThan(0.5);
      expect(world('tree')).toBeGreaterThan(0.08);
    }
  });

  it('only begin on wide maps, with room for everyone', () => {
    for (const id of NEW_WORLDS) {
      const { size, animals } = readyWorld(id, 1);
      const { width, height, capacity } = WORLD_SIZES[size];
      expect(width).toBeGreaterThanOrEqual(192);
      const count = Object.values(animals).reduce((sum, each) => sum + each, 0);
      // Out of 1000 cells. Lakeside had 40 at first and about 80 later.
      expect((count * 1000) / (width * height)).toBeLessThan(18);
      expect((capacity * 1000) / (width * height)).toBeLessThan(27);
    }
  });

  it('never change, because links only have their names', () => {
    const codes = WORLD_IDS.map((id) => {
      const { size, terrain } = readyWorld(id, 1);
      const code = terrain.reduce((hash, kind) => Math.imul(hash ^ kind, 0x0100_0193), 0x811c_9dc5);
      return [id, size, (code >>> 0).toString(16)];
    });
    expect(codes).toMatchInlineSnapshot(`
      [
        [
          "lakeside",
          "medium",
          "b95c001f",
        ],
        [
          "forest",
          "medium",
          "600613ec",
        ],
        [
          "islands",
          "large",
          "9348873",
        ],
        [
          "valley",
          "wide",
          "ff62bd1a",
        ],
        [
          "wilderness",
          "giant",
          "45ed06d7",
        ],
        [
          "empty",
          "medium",
          "8e5f66ad",
        ],
        [
          "lakes",
          "broad",
          "206fcd5",
        ],
        [
          "dale",
          "broad",
          "ff62bd1a",
        ],
        [
          "woods",
          "vast",
          "e967e90a",
        ],
        [
          "isles",
          "vast",
          "934648ac",
        ],
        [
          "wilds",
          "vast",
          "45ed06d7",
        ],
        [
          "plain",
          "broad",
          "e7fca68b",
        ],
      ]
    `);
  });

  it('have every species, except for the empty one', () => {
    for (const id of WORLD_IDS) {
      const { animals } = readyWorld(id, 1);
      for (const species of SPECIES) expect(animals[species] > 0).toBe(!isEmpty(id));
    }
  });
});
