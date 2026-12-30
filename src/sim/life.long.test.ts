import { describe, expect, it } from 'vitest';
import { readyWorld } from '../worlds/index.ts';
import { SPECIES, countAnimals, createWorld, stepWorld } from './index.ts';
import { animals, findFaults, makeSetup } from './testing.ts';

describe('a world', () => {
  it('is full of life for ten minutes', () => {
    const world = createWorld(readyWorld('lakeside', 1));
    const seen = new Set<string>();
    const happened = new Set<string>();
    while (world.tick < 6000) {
      stepWorld(world);
      expect(findFaults(world)).toEqual([]);
      for (const { species, activity } of world.animals) seen.add(`${species} ${activity}`);
      for (const { kind } of world.events) happened.add(kind);
      for (const species of SPECIES) expect(countAnimals(world)[species]).toBeGreaterThan(1);
    }
    const everyone = ['idle', 'wander', 'toWater', 'drink', 'rest', 'court', 'follow'];
    const special = {
      rabbit: ['forage', 'graze', 'flee'],
      deer: ['forage', 'graze', 'pick', 'flee', 'gather'],
      fox: ['forage', 'pick', 'hunt', 'eat'],
      wolf: ['hunt', 'eat', 'gather'],
    };
    const possible = SPECIES.flatMap((species) =>
      [...everyone, ...special[species]].map((activity) => `${species} ${activity}`),
    );
    expect([...seen].sort()).toEqual(possible.sort());
    expect([...happened].sort()).toEqual(['born', 'caught', 'died']);
  });

  it('favors no direction', () => {
    // On an even meadow the animals must not drift to one side.
    let [x, y, count] = [0, 0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const world = createWorld(makeSetup({ seed, animals: animals({ rabbit: 80 }) }));
      while (world.tick < 400) stepWorld(world);
      for (const { at } of world.animals) {
        x += at % world.width;
        y += Math.floor(at / world.width);
        count++;
      }
    }
    expect(Math.abs(x / count - 31.5)).toBeLessThan(2.5);
    expect(Math.abs(y / count - 19.5)).toBeLessThan(2.5);
  });
});
