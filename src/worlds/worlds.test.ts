import { describe, expect, it } from 'vitest';
import { SPECIES, Terrain, countAnimals, createWorld, stepWorld } from '../sim/index.ts';
import { findFaults } from '../sim/testing.ts';
import { WORLD_IDS, readyWorld, type WorldId } from './index.ts';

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
    if (id !== 'empty') expect(first.animals).not.toEqual(second.animals);
    for (let i = 0; i < 50; i++) stepWorld(first);
    expect(findFaults(first)).toEqual([]);
  });

  it('look like their names', () => {
    const [lakeside, forest, islands, empty] = (
      ['lakeside', 'forest', 'islands', 'empty'] as const
    ).map(shares);
    expect(lakeside?.('meadow')).toBeGreaterThan(0.6);
    expect(lakeside?.('water')).toBeGreaterThan(0.1);
    expect(forest?.('tree')).toBeGreaterThan(2 * (lakeside?.('tree') ?? 0));
    expect(forest?.('bush')).toBeGreaterThan(lakeside?.('bush') ?? 0);
    expect(islands?.('water')).toBeGreaterThan(0.25);
    expect(islands?.('meadow')).toBeGreaterThan(0.3);
    expect(empty?.('meadow')).toBeGreaterThan(0.95);
    expect(empty?.('water')).toBeGreaterThan(0);
    for (const world of [shares('valley'), shares('wilderness')]) {
      expect(world('water')).toBeGreaterThan(0.08);
      expect(world('meadow')).toBeGreaterThan(0.5);
      expect(world('tree')).toBeGreaterThan(0.08);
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
      ]
    `);
  });

  it('have every species, except for the empty one', () => {
    for (const id of WORLD_IDS) {
      const { animals } = readyWorld(id, 1);
      for (const species of SPECIES) expect(animals[species] > 0).toBe(id !== 'empty');
    }
  });
});
