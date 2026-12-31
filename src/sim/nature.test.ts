import { describe, expect, it } from 'vitest';
import { applyAction, type Action, type Brush, type BrushSize } from './actions.ts';
import { cell } from './cells.ts';
import {
  Terrain,
  createTerrain,
  stepWorld,
  type Weather,
  type World,
  type WorldEvent,
} from './index.ts';
import { at, findFaults, makeEmpty } from './testing.ts';
import { addAnimal } from './world.ts';

let strokes = 0;
const use = (world: World, brush: Brush, places: number[], size: BrushSize = 0) => {
  applyAction(world, { kind: 'brush', brush, size, stroke: ++strokes, places });
};
const weather = (world: World, kind: Weather) => {
  applyAction(world, { kind: 'weather', weather: kind } satisfies Action);
};
/** Runs for some ticks, and gives back all that happened. */
function run(world: World, ticks: number): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    stepWorld(world);
    events.push(...world.events);
  }
  return events;
}
const count = (cells: Uint8Array, matches: (value: number) => boolean) =>
  cells.reduce((sum, value) => sum + (matches(value) ? 1 : 0), 0);
const flames = (world: World) => count(world.fire, (ticks) => ticks > 0);

describe('the weather', () => {
  it('passes by itself, and can be ended', () => {
    const world = makeEmpty();
    weather(world, 'rain');
    expect(world.events).toEqual([{ kind: 'weather', weather: 'rain', before: 'clear' }]);
    weather(world, 'rain');
    expect(world.events).toEqual([]);
    expect(run(world, 399)).toEqual([]);
    expect(run(world, 1)).toEqual([{ kind: 'weather', weather: 'clear', before: 'rain' }]);
    weather(world, 'drought');
    run(world, 100);
    expect(world.weather).toBe('drought');
    weather(world, 'clear');
    expect(world.weather).toBe('clear');
  });

  it('decides how fast the grass grows', () => {
    const grown = (kind: 'clear' | 'rain' | 'drought') => {
      const world = makeEmpty();
      world.plants.forEach((amount, index) => (world.plants[index] = amount > 0 ? 20 : 0));
      weather(world, kind);
      run(world, 100);
      return world.plants.reduce((sum, amount) => sum + amount, 0);
    };
    const start = 20 * (64 * 40 - 8 * 6);
    const clear = grown('clear') - start;
    expect(grown('rain') - start).toBeGreaterThan(clear * 2);
    expect(grown('drought') - start).toBeLessThan(clear / 3);
  });

  it('decides how thirsty animals get', () => {
    const left = (kind: 'clear' | 'rain' | 'drought') => {
      const world = makeEmpty();
      const { id } = addAnimal(world, 'deer', at(3, 3), { breedsAt: 1e6 });
      weather(world, kind);
      run(world, 100);
      return 10_000 - (world.byId.get(id)?.water ?? 0);
    };
    expect(left('clear')).toBe(700);
    expect(left('rain')).toBeGreaterThan(300);
    expect(left('rain')).toBeLessThan(400);
    expect(left('drought')).toBeGreaterThan(1000);
  });
});

describe('a fire', () => {
  /** A dry meadow with a wall from the top to the bottom. */
  const walled = (wall: number) => {
    const world = makeEmpty({
      terrain: createTerrain('small', (x) => (x === 30 || x === 31 ? wall : Terrain.meadow)),
    });
    world.plants.forEach((amount, index) => (world.plants[index] = amount > 0 ? 100 : 0));
    return world;
  };

  it('spreads over grass, but never over water, sand or rocks', () => {
    for (const wall of [Terrain.water, Terrain.sand, Terrain.rock]) {
      const world = walled(wall);
      weather(world, 'drought');
      use(world, 'fire', [at(25, 20)], 1);
      expect(world.events).toContainEqual({ kind: 'fire', at: at(24, 19) });
      let burnt = 0;
      while (world.blaze) {
        burnt = world.blaze.burnt;
        stepWorld(world);
        expect(world.fire.some((ticks, index) => ticks > 0 && index % 64 >= 30)).toBe(false);
        expect(world.tick).toBeLessThan(6000);
      }
      expect(burnt).toBeGreaterThan(500);
      expect(world.events).toContainEqual({
        kind: 'fireEnded',
        at: at(24, 19),
        count: expect.any(Number) as number,
      });
      expect(findFaults(world)).toEqual([]);
    }
  });

  it('only burns what can burn', () => {
    const world = walled(Terrain.rock);
    use(world, 'fire', [at(30, 5)]);
    world.plants[at(5, 5)] = 20;
    use(world, 'fire', [at(5, 5)]);
    expect(world.blaze).toBeNull();
    expect(world.strokes).toEqual([]);
  });

  it('is put out by rain, which saves the trees', () => {
    const terrain = createTerrain('small', () => Terrain.tree);
    const dry = makeEmpty({ terrain });
    const wet = makeEmpty({ terrain });
    for (const world of [dry, wet]) use(world, 'fire', [at(32, 20)], 3);
    run(dry, 160);
    run(wet, 160);
    weather(wet, 'rain');
    const burning = flames(wet);
    expect(burning).toBeGreaterThan(20);
    run(wet, 90);
    expect(flames(wet)).toBeLessThan(burning / 2);
    run(wet, 400);
    run(dry, 490);
    expect(wet.blaze).toBeNull();
    expect(dry.blaze).not.toBeNull();
    const burnt = (world: World) => count(world.terrain, (kind) => kind === Terrain.burnt);
    expect(burnt(wet)).toBeLessThan(burnt(dry));
    expect(burnt(dry)).toBeGreaterThan(20);
  });

  it('leaves burnt trees and bare ground, and all of it grows again', () => {
    const world = makeEmpty({
      terrain: createTerrain('small', (x, y) =>
        x < 12 && y < 12 ? (x % 2 === 0 ? Terrain.tree : Terrain.bush) : Terrain.rock,
      ),
    });
    use(world, 'fire', [at(6, 6)], 3);
    while (world.blaze) stepWorld(world);
    const burnt = count(world.terrain, (kind) => kind === Terrain.burnt);
    expect(burnt).toBeGreaterThan(5);
    expect(count(world.terrain, (kind) => kind === Terrain.bush)).toBe(72);
    expect(world.plants[at(7, 6)]).toBeLessThan(10);
    run(world, 12_000);
    expect(count(world.terrain, (kind) => kind === Terrain.burnt)).toBeLessThan(burnt / 10);
    expect(world.plants[at(7, 6)]).toBeGreaterThan(60);
  });

  it('makes all animals run, also those that sleep', () => {
    for (const species of ['rabbit', 'deer', 'fox', 'wolf'] as const) {
      const world = makeEmpty();
      const animal = addAnimal(world, species, at(10, 10), { rest: 100, breedsAt: 1e6 });
      run(world, 1);
      expect(animal.activity).toBe('rest');
      use(world, 'fire', [at(13, 10)], 1);
      run(world, 1);
      expect(animal.activity).toBe('escape');
      run(world, 12);
      expect(animal.at % 64).toBeLessThan(10);
      expect(world.byId.has(animal.id)).toBe(true);
    }
  });

  it('is never walked into, and can kill whoever is in the middle of it', () => {
    let lost = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const world = makeEmpty({ seed });
      world.plants.fill(100);
      const animal = addAnimal(world, 'rabbit', at(10, 10), { breedsAt: 1e6 });
      use(world, 'fire', [at(10, 10)], 3);
      for (let tick = 0; tick < 200 && world.byId.has(animal.id); tick++) {
        const before = animal.at;
        const burning = world.fire.slice();
        stepWorld(world);
        if (animal.at !== before && world.fire[animal.at] !== 0) {
          // It was not burning when the step began.
          expect(burning[animal.at]).toBe(0);
        }
        for (const event of world.events) {
          if (event.kind !== 'died') continue;
          expect(event).toMatchObject({ cause: 'fire', id: animal.id, at: animal.at });
          lost++;
        }
      }
    }
    expect(lost).toBeGreaterThan(0);
    expect(lost).toBeLessThan(20);
  });
});

describe('the clock and the reach of a fire', () => {
  /** Ticks until a fire in the middle of a dry meadow has come ten cells to the east, and its share. */
  const measure = (kind: Weather, direction: number, strength: number, seed: number) => {
    const world = makeEmpty({ seed, terrain: createTerrain('small', () => Terrain.meadow) });
    world.plants.fill(100);
    weather(world, kind);
    use(world, 'fire', [at(32, 20)], 1);
    let ticks = 0;
    let burnt = 0;
    for (let { blaze } = world; blaze && world.tick < 6000; { blaze } = world) {
      ({ burnt } = blaze);
      world.windDirection = direction;
      world.windStrength = strength;
      world.moisture = kind === 'drought' ? 0 : 400;
      stepWorld(world);
      if (ticks > 0) continue;
      for (let y = 0; y < 40; y++) if (cell(world.fire, at(42, y)) > 0) ticks = world.tick;
    }
    return { ticks, share: burnt / world.terrain.length };
  };
  const seeds = [1, 2, 3, 4, 5];
  const average = (values: number[]) => values.reduce((sum, value) => sum + value) / values.length;

  it('is slow, runs with the wind, and creeps against it', () => {
    const times = (direction: number, strength: number) =>
      average(seeds.map((seed) => measure('drought', direction, strength, seed).ticks || 6000));
    const [calm, behind, against] = [times(0, 0), times(0, 2), times(4, 2)];
    expect(calm).toBeGreaterThan(200);
    expect(behind).toBeLessThan(calm);
    expect(against).toBeGreaterThan(calm * 1.5);
  });

  it('leaves most of the land alone', () => {
    for (const seed of seeds) {
      expect(measure('clear', 0, 3, seed).share).toBeLessThan(0.14);
      expect(measure('drought', 0, 3, seed).share).toBeLessThan(0.28);
    }
  });
});

describe('the last one of a species', () => {
  it('is missed', () => {
    const world = makeEmpty();
    addAnimal(world, 'fox', at(3, 3), { water: 5, breedsAt: 1e6 });
    addAnimal(world, 'deer', at(9, 9), { water: 5, breedsAt: 1e6 });
    addAnimal(world, 'deer', at(9, 9), { breedsAt: 1e6 });
    const events = run(world, 3);
    expect(events.filter(({ kind }) => kind === 'died')).toHaveLength(2);
    expect(events.filter(({ kind }) => kind === 'gone')).toMatchObject([{ species: 'fox' }]);
  });
});
