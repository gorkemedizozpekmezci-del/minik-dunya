import { describe, expect, it } from 'vitest';
import { lookAround } from './paths.ts';
import {
  DEFAULT_SETTINGS,
  FULL,
  SPECIES,
  Terrain,
  countAnimals,
  createTerrain,
  createWorld,
  fingerprint,
  stepWorld,
  type Settings,
  type World,
  type WorldSize,
} from './index.ts';
import { Draw, draw, tickKey } from './random.ts';
import { TRAITS, type Species } from './species.ts';
import { NO_WATER } from './terrain.ts';
import { addPlenty, animals, at, findFaults, makeEmpty, makeSetup } from './testing.ts';
import { addAnimal, removeAnimal, type Animal } from './world.ts';

/** Runs until something is true, and says how many ticks it took. */
function until(world: World, done: () => boolean, limit = 400): number {
  const start = world.tick;
  while (!done()) {
    if (world.tick - start >= limit) throw new Error(`Still not done after ${limit} ticks`);
    stepWorld(world);
  }
  return world.tick - start;
}
const run = (world: World, ticks: number) => {
  const end = world.tick + ticks;
  while (world.tick < end) stepWorld(world);
};
const settings = (changes: Partial<Settings>) => ({
  settings: { ...DEFAULT_SETTINGS, arrivals: 0, ...changes },
});
/** Not old enough to have young. */
const calm: Partial<Animal> = { breedsAt: 1_000_000 };

describe('random numbers', () => {
  it('are spread evenly, also for neighboring ids, ticks, purposes and seeds', () => {
    for (const change of ['who', 'tick', 'purpose', 'seed']) {
      const counts = new Array<number>(10).fill(0);
      for (let i = 0; i < 20_000; i++) {
        const key = tickKey(change === 'seed' ? i : 7, change === 'tick' ? i : 3);
        const purpose = change === 'purpose' ? i : Draw.growth;
        const value = draw(key, change === 'who' ? i : 5, purpose, 10);
        counts[value] = (counts[value] ?? 0) + 1;
      }
      for (const count of counts) expect(Math.abs(count - 2000), change).toBeLessThan(200);
    }
  });

  it('never share a purpose', () => {
    expect(new Set(Object.values(Draw)).size).toBe(Object.keys(Draw).length);
  });
});

describe('the start of a world', () => {
  it('has the animals of the setup, on walkable ground', () => {
    const world = createWorld(makeSetup());
    expect(countAnimals(world)).toEqual(animals({ rabbit: 40, fox: 4 }));
    run(world, 1);
    expect(findFaults(world)).toEqual([]);
  });

  it('is never too full, and can be without any ground', () => {
    const crowded = createWorld(makeSetup({ animals: animals({ rabbit: 600, fox: 600 }) }));
    expect(crowded.animals).toHaveLength(600);
    const size = 'giant';
    const terrain = createTerrain(size);
    const giant = createWorld(makeSetup({ size, terrain, animals: animals({ rabbit: 1300 }) }));
    expect(giant.animals).toHaveLength(1200);
    run(giant, 30);
    expect(findFaults(giant)).toEqual([]);
    const sea = createWorld(makeSetup({ terrain: createTerrain('small', () => Terrain.water) }));
    run(sea, 700);
    // Only fish find a way there.
    expect(sea.animals.every(({ species }) => species === 'fish')).toBe(true);
  });
});

describe('the fingerprint', () => {
  it('is the same for the same state, and another one after any change', () => {
    const original = fingerprint(createWorld(makeSetup()));
    expect(original).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprint(createWorld(makeSetup()))).toBe(original);
    const changed = (change: (world: World, animal: Animal) => void) => {
      const world = createWorld(makeSetup());
      change(world, world.animals[7] as Animal);
      return fingerprint(world);
    };
    const all = [
      original,
      changed((world) => world.tick++),
      changed((world) => world.nextId++),
      changed((world) => (world.missingSince.fox = 5)),
      changed((world) => (world.plants[9] = 1)),
      changed((world) => (world.terrain[9] = Terrain.rock)),
      changed((world) => (world.fire[9] = 3)),
      changed((world) => (world.embers[9] = 3)),
      changed((world) => (world.weather = 'rain')),
      changed((world) => (world.weatherEnds = 7)),
      changed((world) => (world.blaze = { at: 9, burnt: 0 })),
      changed((world) => (world.blaze = { at: 9, burnt: 1 })),
      changed((world) => world.animals.pop()),
      changed((_, animal) => (animal.activity = 'graze')),
      ...(['age', 'from', 'at', 'since', 'until', 'food', 'water', 'rest', 'other'] as const).map(
        (field) => changed((_, animal) => (animal[field] += 1)),
      ),
      ...(['destination', 'breedsAt', 'huntEnds', 'huntsAt'] as const).map((field) =>
        changed((_, animal) => (animal[field] += 1)),
      ),
    ];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('homes', () => {
  it('are never shut in without water', () => {
    // Half of the map lies behind a wall, away from the pond.
    const terrain = createTerrain('small', (x, y) =>
      x === 40 ? Terrain.rock : x === 5 && y === 5 ? Terrain.water : Terrain.meadow,
    );
    const world = createWorld(makeSetup({ terrain }));
    for (const animal of world.animals) expect(animal.at % 64).toBeLessThan(40);
  });
});

describe('the way to water', () => {
  it('leads around obstacles', () => {
    // A wall with a single gap at the bottom.
    const terrain = createTerrain('small', (x, y) =>
      x === 0 && y === 0 ? Terrain.water : x === 3 && y < 39 ? Terrain.rock : Terrain.meadow,
    );
    const world = makeEmpty({ terrain });
    expect(world.waterDistance[at(2, 0)]).toBe(2);
    expect(world.waterDistance[at(4, 0)]).toBe(39 + 39 + 4);
    expect(world.waterDistance[at(3, 5)]).toBe(NO_WATER);
  });

  it('is not known without water', () => {
    const world = makeEmpty({ terrain: createTerrain('small') });
    addAnimal(world, 'rabbit', at(5, 5), { water: 60 });
    run(world, 5);
    expect(countAnimals(world).rabbit).toBe(1);
    run(world, 5);
    expect(world.events).toEqual([]);
    expect(countAnimals(world).rabbit).toBe(0);
  });
});

describe('looking around', () => {
  it('finds the shortest ways, and none diagonally between two obstacles', () => {
    const terrain = createTerrain('small', (x, y) =>
      (x === 6 && y === 5) || (x === 5 && y === 6) ? Terrain.tree : Terrain.meadow,
    );
    const world = makeEmpty({ terrain });
    const { id } = addAnimal(world, 'rabbit', at(5, 5));
    const places = lookAround(world, 3, id, 6);
    expect(places[0]).toEqual({ at: at(5, 5), distance: 0, first: at(5, 5) });
    expect(places.find((place) => place.at === at(6, 6))?.distance).toBe(6);
    expect(places.find((place) => place.at === at(3, 4))).toMatchObject({ distance: 2 });
    expect(places.some((place) => place.at === at(6, 5))).toBe(false);
    expect(new Set(places.map((place) => place.at)).size).toBe(places.length);
  });
});

describe('a rabbit', () => {
  it('goes to the water when it is thirsty, drinks its fill and looks at the water', () => {
    const world = makeEmpty();
    const rabbit = addAnimal(world, 'rabbit', at(20, 20), { ...calm, water: 3000 });
    until(world, () => rabbit.activity === 'drink');
    expect(rabbit.at).toBe(at(27, rabbit.at >> 6));
    expect(rabbit.facing).toBe(1);
    until(world, () => rabbit.activity !== 'drink');
    expect(rabbit.water).toBeGreaterThan(9000);
  });

  it('goes to the grass when it is hungry, and eats it', () => {
    const world = makeEmpty();
    world.plants.fill(0);
    world.plants[at(9, 8)] = 100;
    const rabbit = addAnimal(world, 'rabbit', at(5, 5), { ...calm, food: 3000 });
    until(world, () => rabbit.activity === 'graze');
    expect(rabbit.at).toBe(at(9, 8));
    until(world, () => rabbit.activity !== 'graze');
    expect(rabbit.food).toBeGreaterThan(4000);
    // The roots stay.
    expect(world.plants[at(9, 8)]).toBeGreaterThanOrEqual(15);
    expect(world.plants[at(9, 8)]).toBeLessThan(25);
  });

  it('sleeps when it is tired, until it is rested', () => {
    const world = makeEmpty();
    const rabbit = addAnimal(world, 'rabbit', at(5, 5), { ...calm, rest: 2000 });
    run(world, 1);
    expect(rabbit.activity).toBe('rest');
    until(world, () => rabbit.activity !== 'rest');
    expect(rabbit.rest).toBeGreaterThan(9000);
  });

  it('runs from a fox that hunts, and does not mind one that sleeps further away', () => {
    const world = makeEmpty();
    const rabbit = addAnimal(world, 'rabbit', at(10, 10), calm);
    const fox = addAnimal(world, 'fox', at(14, 10), { ...calm, rest: 100 });
    run(world, 2);
    expect(fox.activity).toBe('rest');
    expect(rabbit.activity).not.toBe('flee');
    Object.assign(fox, { rest: FULL, food: 1000, until: world.tick });
    until(world, () => rabbit.activity === 'flee', 60);
    expect(fox.activity).toBe('hunt');
    expect(rabbit.other).toBe(fox.id);
    expect(rabbit.until - rabbit.since).toBeLessThanOrEqual(4);
  });
});

describe('a fox', () => {
  it('catches a rabbit in the end, eats, and shares it with its young', () => {
    // A small clearing, so that the rabbit cannot run far.
    const terrain = createTerrain('small', (x, y) =>
      x >= 9 && x < 15 && y >= 9 && y < 13 ? Terrain.meadow : Terrain.tree,
    );
    const world = makeEmpty({ terrain });
    const mother = addAnimal(world, 'fox', at(10, 10), { ...calm, food: 2000 });
    const cub = addAnimal(world, 'fox', at(10, 11), { age: 0, mother: mother.id, food: 2000 });
    addAnimal(world, 'rabbit', at(13, 10), calm);
    const events: string[] = [];
    until(world, () => {
      events.push(...world.events.map((event) => event.kind));
      return countAnimals(world).rabbit === 0;
    });
    expect(events).toContain('caught');
    expect(mother.activity).toBe('eat');
    expect(mother.food).toBeGreaterThan(5500);
    expect(cub.food).toBeGreaterThan(5500);
  });

  it('leaves the last rabbits alone, unless it starves', () => {
    const hunts = (rabbits: number, food: number, plenty = true) => {
      const world = makeEmpty();
      if (plenty) addPlenty(world, 'rabbit');
      const fox = addAnimal(world, 'fox', at(10, 10), { ...calm, food });
      for (let i = 0; i < rabbits; i++) addAnimal(world, 'rabbit', at(14, 9 + i), calm);
      run(world, 1);
      return fox.activity === 'hunt';
    };
    expect([hunts(1, 5000), hunts(2, 5000)]).toEqual([false, false]);
    expect([hunts(3, 5000), hunts(1, 2000)]).toEqual([true, true]);
    // Three of them are not many if there are no others in the whole world.
    expect([hunts(3, 5000, false), hunts(3, 2000, false)]).toEqual([false, true]);
  });

  it('gives up after a while if it cannot get there', () => {
    // The rabbit sits still behind the ends of a very long wall.
    const terrain = createTerrain('small', (x) => (x === 12 ? Terrain.rock : Terrain.meadow));
    const world = makeEmpty({ terrain });
    const fox = addAnimal(world, 'fox', at(10, 10), { ...calm, food: 2000 });
    addAnimal(world, 'rabbit', at(14, 10), calm);
    run(world, 100);
    expect(fox.activity).not.toBe('hunt');
    expect(countAnimals(world).rabbit).toBe(1);
  });

  it('catches its breath after a hunt without success', () => {
    const world = makeEmpty();
    const fox = addAnimal(world, 'fox', at(10, 10), { ...calm, food: 2000 });
    addAnimal(world, 'rabbit', at(18, 10), calm);
    fox.activity = 'hunt';
    fox.huntEnds = 1;
    run(world, 1);
    expect(fox.huntsAt).toBeGreaterThan(world.tick + 100);
    run(world, 60);
    expect(fox.activity).not.toBe('hunt');
  });

  it('does not hunt while it is young', () => {
    const world = makeEmpty();
    const cub = addAnimal(world, 'fox', at(10, 10), { age: 0, food: 4000 });
    addAnimal(world, 'rabbit', at(12, 10), calm);
    for (let i = 0; i < 200; i++) {
      stepWorld(world);
      expect(cub.activity).not.toBe('hunt');
    }
  });
});

describe('a pack', () => {
  it('shares a deer, and leaves nothing for one that died in the same tick', () => {
    let hunts = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const world = makeEmpty({ seed });
      const hungry = { ...calm, food: 3000 };
      const dead = addAnimal(world, 'wolf', at(9, 10), hungry);
      const hunter = addAnimal(world, 'wolf', at(10, 10), { ...hungry, food: 2000 });
      // They are still busy with something else.
      const pack = [0, 1, 2].map((y) =>
        addAnimal(world, 'wolf', at(12, 9 + y), { ...hungry, until: 9 }),
      );
      addAnimal(world, 'deer', at(11, 10), { ...calm, until: 9 });
      removeAnimal(world, dead);
      run(world, 1);
      if (countAnimals(world).deer > 0) continue;
      hunts++;
      expect(hunter.food).toBeGreaterThan(7000);
      for (const wolf of pack) expect(wolf.food).toBeGreaterThan(8000);
      expect(dead.food).toBe(3000);
    }
    expect(hunts).toBeGreaterThan(0);
  });
});

describe('a partner', () => {
  const pairAt = (size: WorldSize, species: Species, apart: number) => {
    const terrain = createTerrain(size, (x, y) =>
      y < 3 && x < 100 ? Terrain.water : Terrain.meadow,
    );
    const world = makeEmpty({ size, terrain });
    const middle = 60 * world.width + 50;
    const ready = { food: FULL, water: FULL, rest: FULL };
    addAnimal(world, species, middle, ready);
    addAnimal(world, species, middle + apart, ready);
    for (let i = 0; i < 12; i++) {
      stepWorld(world);
      if (world.animals.some(({ activity }) => activity === 'court')) return true;
    }
    return false;
  };

  it('is heard from far away by hunters, but only on the maps with more room', () => {
    for (const size of ['broad', 'vast'] as const) {
      expect(pairAt(size, 'wolf', 30)).toBe(true);
      expect(pairAt(size, 'fox', 30)).toBe(true);
      expect(pairAt(size, 'wolf', 60)).toBe(false);
      expect(pairAt(size, 'deer', 30)).toBe(false);
      expect(pairAt(size, 'owl', 60)).toBe(true);
    }
    // These have the rules of 2.0.0, which must not change.
    for (const size of ['wide', 'giant'] as const) {
      expect(pairAt(size, 'wolf', 30)).toBe(false);
      expect(pairAt(size, 'wolf', 8)).toBe(true);
      expect(pairAt(size, 'owl', 60)).toBe(false);
      expect(pairAt(size, 'owl', 30)).toBe(true);
    }
  });
});

describe('a family', () => {
  it('starts when two adults meet, and the young stay with their mother', () => {
    const world = makeEmpty();
    addAnimal(world, 'rabbit', at(10, 10));
    addAnimal(world, 'rabbit', at(14, 10));
    until(world, () => world.events.some((event) => event.kind === 'born'));
    const young = world.animals.filter((animal) => animal.mother !== 0);
    expect(young.length).toBeGreaterThanOrEqual(1);
    expect(young.length).toBeLessThanOrEqual(TRAITS.rabbit.maxLitter);
    const mother = world.byId.get(young[0]?.mother ?? 0);
    expect(mother?.breedsAt).toBe(world.tick + TRAITS.rabbit.breedingPause);
    expect(mother?.activity).toBe('court');
    let followed = false;
    for (let i = 0; i < 350; i++) {
      stepWorld(world);
      followed ||= young.some((animal) => animal.activity === 'follow');
    }
    expect(followed).toBe(true);
    for (const animal of young) {
      const [dx, dy] = [
        Math.abs((animal.at % 64) - ((mother?.at ?? 0) % 64)),
        Math.abs((animal.at >> 6) - ((mother?.at ?? 0) >> 6)),
      ];
      expect(Math.max(dx, dy)).toBeLessThan(9);
    }
  });

  it('does not grow where it is crowded already', () => {
    const world = makeEmpty();
    for (let i = 0; i < 12; i++) addAnimal(world, 'rabbit', at(10 + (i % 4), 10 + (i >> 2)));
    run(world, 10);
    expect(countAnimals(world).rabbit).toBe(12);
  });

  it('ends when a species has its share of the world, which leaves room for the others', () => {
    const world = makeEmpty({ terrain: createTerrain('small') });
    // They are at the other end of the map, and too crowded to have young.
    while (world.animals.length < 120) addAnimal(world, 'deer', at(60, 35), calm);
    const pair = (species: Species, x: number) => {
      for (const y of [5, 6]) addAnimal(world, species, at(x, y));
    };
    pair('deer', 5);
    pair('rabbit', 20);
    pair('fox', 45);
    run(world, 40);
    const { deer, rabbit, fox } = countAnimals(world);
    expect(deer).toBe(122);
    expect(rabbit).toBeGreaterThan(2);
    expect(fox).toBeGreaterThan(2);
  });

  it('has young sooner with the setting for it', () => {
    const world = makeEmpty(settings({ breeding: 200 }));
    addAnimal(world, 'rabbit', at(10, 10));
    addAnimal(world, 'rabbit', at(10, 11));
    until(world, () => world.events.some((event) => event.kind === 'born'));
    expect(Math.max(...world.animals.map((animal) => animal.breedsAt))).toBe(world.tick + 215);
  });
});

describe('life and death', () => {
  const lifeOf = (species: 'rabbit' | 'fox', details: Partial<Animal>, changes = {}) => {
    const world = makeEmpty({ terrain: createTerrain('small'), ...settings(changes) });
    world.plants.fill(0);
    addAnimal(world, species, at(5, 5), { ...calm, ...details });
    let end = '';
    const ticks = until(
      world,
      () => {
        const [event] = world.events;
        if (event?.kind === 'died') end = event.cause;
        return end !== '';
      },
      4000,
    );
    return { end, ticks };
  };

  it('ends with old age, hunger or thirst', () => {
    expect(lifeOf('rabbit', { age: TRAITS.rabbit.lifespan - 10 })).toEqual({
      end: 'age',
      ticks: 10,
    });
    expect(lifeOf('rabbit', { food: 110 })).toEqual({ end: 'hunger', ticks: 10 });
    expect(lifeOf('fox', { water: 70 })).toEqual({ end: 'thirst', ticks: 10 });
  });

  it('follows the settings', () => {
    const { lifespan } = TRAITS.rabbit;
    expect(lifeOf('rabbit', { age: lifespan / 2 - 5 }, { lifespan: 50 }).ticks).toBe(5);
    expect(lifeOf('fox', { water: 1400 }, { thirst: 200 }).ticks).toBe(100);
    // 5 at 150 %: 7 or 8 in a tick, 7.5 on average.
    const hungry = lifeOf('fox', { food: 1500 }, { appetite: 150 });
    expect(hungry.end).toBe('hunger');
    expect(Math.abs(hungry.ticks - 200)).toBeLessThan(5);
  });
});

describe('grass', () => {
  it('grows on the meadow only, and faster with the setting for it', () => {
    const growth = (percent: number) => {
      const terrain = createTerrain('small', (x) => (x < 32 ? Terrain.sand : Terrain.meadow));
      const world = makeEmpty({ terrain, ...settings({ growth: percent }) });
      world.plants.fill(0);
      run(world, 300);
      expect(world.plants.every((amount, index) => amount === 0 || index % 64 >= 32)).toBe(true);
      return world.plants.reduce((sum, amount) => sum + amount, 0);
    };
    const [slow, fast] = [growth(50), growth(200)];
    expect(slow).toBeGreaterThan(0);
    expect(fast / slow).toBeGreaterThan(3);
  });
});

describe('a deer', () => {
  it('eats berries from a bush, and leaves some', () => {
    const terrain = createTerrain('small', (x, y) => (x === 9 && y === 8 ? Terrain.bush : 0));
    const world = makeEmpty({ terrain });
    world.plants.fill(0);
    world.plants[at(9, 8)] = 100;
    const deer = addAnimal(world, 'deer', at(5, 5), { ...calm, food: 3000 });
    until(world, () => deer.activity === 'pick');
    expect(deer.at).toBe(at(9, 8));
    until(world, () => deer.activity !== 'pick');
    expect(deer.food).toBeGreaterThan(6000);
    expect(world.plants[at(9, 8)]).toBeGreaterThanOrEqual(15);
  });

  it('shares no berries with a rabbit, because rabbits only eat grass', () => {
    const terrain = createTerrain('small', () => Terrain.bush);
    const world = makeEmpty({ terrain });
    const rabbit = addAnimal(world, 'rabbit', at(5, 5), { ...calm, food: 3000 });
    for (let i = 0; i < 100; i++) {
      stepWorld(world);
      expect(['pick', 'graze']).not.toContain(rabbit.activity);
    }
  });

  it('joins its herd when it is alone', () => {
    const world = makeEmpty();
    const one = addAnimal(world, 'deer', at(5, 5), calm);
    const other = addAnimal(world, 'deer', at(12, 5), { ...calm, rest: 100 });
    until(world, () => one.activity === 'gather');
    expect(one.other).toBe(other.id);
    until(world, () => Math.abs((one.at % 64) - (other.at % 64)) <= 4);
  });

  it('runs from a wolf that hunts, but not from a fox', () => {
    const run = (species: 'fox' | 'wolf') => {
      const world = makeEmpty();
      const deer = addAnimal(world, 'deer', at(10, 10), calm);
      const hunter = addAnimal(world, species, at(15, 10), { ...calm, food: 4000 });
      let fled = false;
      for (let i = 0; i < 60; i++) {
        stepWorld(world);
        fled ||= deer.activity === 'flee' && deer.other === hunter.id;
      }
      return fled;
    };
    expect(run('wolf')).toBe(true);
    expect(run('fox')).toBe(false);
  });
});

describe('a wolf', () => {
  it('prefers a deer to a rabbit that is closer, and the pack eats with it', () => {
    // A clearing, so that the deer cannot run far.
    const terrain = createTerrain('small', (x, y) =>
      x >= 9 && x < 17 && y >= 9 && y < 13 ? Terrain.meadow : Terrain.tree,
    );
    const world = makeEmpty({ terrain });
    const wolf = addAnimal(world, 'wolf', at(9, 9), { ...calm, food: 4000 });
    const friend = addAnimal(world, 'wolf', at(9, 10), { ...calm, food: 7000 });
    const fullCub = addAnimal(world, 'wolf', at(9, 11), { age: 0, mother: wolf.id, food: 3000 });
    addAnimal(world, 'rabbit', at(11, 9), calm);
    addAnimal(world, 'deer', at(15, 11), calm);
    until(world, () => world.events.some((event) => event.kind === 'caught'), 1000);
    expect(world.events.find((event) => event.kind === 'caught')).toMatchObject({
      species: 'deer',
      hunter: 'wolf',
    });
    for (const { food } of [wolf, friend, fullCub]) expect(food).toBeGreaterThan(8000);
  });
});

describe('a fox without prey', () => {
  it('lives on berries', () => {
    const terrain = createTerrain('small', (x, y) => ((x + y) % 5 === 0 ? Terrain.bush : 0));
    const world = makeEmpty({ terrain });
    const fox = addAnimal(world, 'fox', at(10, 10), { ...calm, food: 4000 });
    until(world, () => fox.activity === 'pick');
  });
});

describe('the crowd', () => {
  it('is counted even if everyone stands on the same cell', () => {
    // A single dry cell in the sea.
    const terrain = createTerrain('small', (x, y) =>
      x === 5 && y === 5 ? Terrain.sand : Terrain.water,
    );
    const world = createWorld(makeSetup({ terrain, animals: animals({ rabbit: 600 }) }));
    expect(world.crowd[at(5, 5)]).toBe(600);
    run(world, 20);
    expect(findFaults(world)).toEqual([]);
  });
});

describe('arrivals', () => {
  it('bring one species after the other to an empty land, hunters only after their prey', () => {
    const world = makeEmpty(settings({ arrivals: 1 }));
    const order: string[] = [];
    while (world.tick < 2500) {
      stepWorld(world);
      for (const event of world.events) if (event.kind === 'arrived') order.push(event.species);
    }
    expect(order.slice(0, 4)).toEqual(['rabbit', 'fish', 'songbird', 'frog']);
    // There are no trees for squirrels.
    expect(new Set(order)).toEqual(new Set(SPECIES.filter((species) => species !== 'squirrel')));
  });

  it('come to the edge of the map', () => {
    const world = makeEmpty(settings({ arrivals: 1 }));
    until(world, () => world.events.some((event) => event.kind === 'arrived'));
    expect(countAnimals(world)).toEqual(animals({ rabbit: 8 }));
    const [first] = world.animals;
    const [x, y] = [(first?.from ?? 0) % 64, (first?.from ?? 0) >> 6];
    expect(x === 0 || y === 0 || x === 63 || y === 39).toBe(true);
  });

  it('come from anywhere on an island, and never if they are switched off', () => {
    const terrain = createTerrain('small', (x, y) =>
      x === 0 || y === 0 || x === 63 || y === 39 ? Terrain.water : Terrain.meadow,
    );
    const island = makeEmpty({ terrain, ...settings({ arrivals: 1 }) });
    run(island, 200);
    expect(countAnimals(island).rabbit).toBe(8);
    const closed = makeEmpty();
    run(closed, 1300);
    expect(closed.animals).toEqual([]);
  });
});
