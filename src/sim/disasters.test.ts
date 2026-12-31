import { describe, expect, it } from 'vitest';
import { applyAction } from './actions.ts';
import { cell } from './cells.ts';
import { MOST } from './climate.ts';
import { MAX_CRACK, QUAKE_REACH, QUIET, passDisaster } from './disasters.ts';
import { fingerprint } from './fingerprint.ts';
import { NO_WATER, Terrain, createTerrain, isWalkable } from './terrain.ts';
import { tickKey } from './random.ts';
import { DEFAULT_SETTINGS } from './settings.ts';
import { isSound } from './soundness.ts';
import { stepWorld } from './step.ts';
import { at, findFaults, makeEmpty, makeSetup } from './testing.ts';
import {
  DISASTERS,
  addAnimal,
  createWorld,
  restoreWorld,
  takeSnapshot,
  type DisasterKind,
  type World,
  type WorldEvent,
} from './world.ts';
import { stepFrom } from './ways.ts';

const start = (world: World, disaster: DisasterKind, place = at(32, 10)) => {
  applyAction(world, { kind: 'disaster', disaster, at: place });
};
const undo = (world: World) => {
  applyAction(world, { kind: 'undo' });
};
const steps = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) stepWorld(world);
};
/** Goes on to the end of the disaster, and returns all that happened. */
function finish(world: World, look: (world: World) => void = () => undefined): WorldEvent[] {
  const events: WorldEvent[] = [];
  while (world.disaster) {
    stepWorld(world);
    events.push(...world.events);
    look(world);
  }
  return events;
}
const count = (cells: Uint8Array, wanted = 1) => cells.filter((value) => value === wanted).length;
/** Without squirrels and birds that would plant something. */
const wood = () =>
  createTerrain('small', (x, y) =>
    x < 3 ? Terrain.water : x % 2 === 0 && y % 2 === 0 ? Terrain.tree : Terrain.meadow,
  );

describe('a disaster', () => {
  it.each(DISASTERS)('begins, ends and is told about: %s', (kind) => {
    const world = makeEmpty({ terrain: wood() });
    start(world, kind);
    const everywhere = kind === 'storm' || kind === 'blizzard' || kind === 'flood';
    const place = everywhere ? null : at(32, 10);
    expect(world.events).toEqual([{ kind: 'disaster', disaster: kind, at: place }]);
    const events = finish(world);
    expect(events.filter((event) => event.kind === 'disasterEnded')).toHaveLength(1);
    expect(events.filter((event) => event.kind === 'disaster')).toHaveLength(0);
    // Its weather goes with it, and that is not told twice.
    expect(world.weather).toBe('clear');
    expect(count(world.flood)).toBe(0);
    expect(world.quietUntil).toBe(world.tick + QUIET);
  });

  it('is the only one at a time', () => {
    const world = makeEmpty();
    start(world, 'flood');
    steps(world, 200);
    expect(count(world.flood)).toBeGreaterThan(0);
    start(world, 'quake');
    expect(world.disaster?.kind).toBe('quake');
    expect(count(world.flood)).toBe(0);
    expect(world.weather).toBe('clear');
    expect(world.events.map(({ kind }) => kind)).toEqual(['disasterEnded', 'disaster']);
  });

  it('does not begin outside of the map', () => {
    const world = makeEmpty();
    for (const place of [-1, 1e9, 0.5, NaN]) start(world, 'quake', place);
    expect(world.disaster).toBeNull();
    expect(world.strokes).toHaveLength(0);
  });

  it('goes on after a world was saved', () => {
    for (const kind of DISASTERS) {
      const world = createWorld(makeSetup({ terrain: wood() }));
      start(world, kind);
      steps(world, 35);
      const snapshot = takeSnapshot(world);
      expect(isSound(snapshot), kind).toBe(true);
      const copy = restoreWorld(snapshot);
      steps(world, 400);
      steps(copy, 400);
      expect(fingerprint(copy), kind).toBe(fingerprint(world));
    }
  });

  it('can be calmed, whoever has called it', () => {
    for (const kind of DISASTERS) {
      const world = makeEmpty();
      start(world, kind);
      steps(world, 40);
      applyAction(world, { kind: 'calm' });
      expect(world.weather).toBe('clear');
      if (kind !== 'flood') {
        expect(world.disaster).toBeNull();
        continue;
      }
      // The water goes back as slowly as ever.
      const wet = count(world.flood);
      expect(wet).toBeGreaterThan(0);
      const { until } = world.disaster ?? { until: 0 };
      expect(until - world.tick).toBeLessThan(100);
      stepWorld(world);
      applyAction(world, { kind: 'calm' });
      expect(world.disaster?.until).toBeLessThanOrEqual(until);
      finish(world, () => {
        expect(count(world.flood)).toBeLessThanOrEqual(wet);
      });
    }
    const world = makeEmpty();
    applyAction(world, { kind: 'calm' });
    expect(world.events).toEqual([]);
  });
});

describe('undo', () => {
  it.each(DISASTERS)('ends a disaster and brings the land back: %s', (kind) => {
    const terrain = createTerrain('small', (x, y) => {
      if (x < 3) return Terrain.water;
      return x % 4 === 0 && y % 3 === 0 ? (x % 8 === 0 ? Terrain.rock : Terrain.tree) : 0;
    });
    for (const ticks of [30, 200, 1200]) {
      const world = makeEmpty({ terrain });
      start(world, kind, at(16, 10));
      steps(world, ticks);
      undo(world);
      expect(world.disaster).toBeNull();
      expect(count(world.flood)).toBe(0);
      expect(world.cracks.every((depth) => depth === 0)).toBe(true);
      expect(world.blaze).toBeNull();
      expect(findFaults(world)).toEqual([]);
      // A tree that has burnt down grows again by itself, as after any fire.
      const before = kind === 'storm' ? world.terrain.map(greenAgain) : world.terrain;
      expect(before).toEqual(terrain);
    }
  });
  const greenAgain = (kind: number) => (kind === Terrain.burnt ? Terrain.tree : kind);

  it('keeps what was drawn later, and does not bring back the dead', () => {
    const world = makeEmpty({ terrain: wood() });
    start(world, 'tornado', at(20, 20));
    finish(world);
    const fallen = [...world.terrain.keys()].filter((i) => world.terrain[i] === Terrain.fallen);
    expect(fallen.length).toBeGreaterThan(2);
    const [first, ...others] = fallen as [number, ...number[]];
    const brush = { kind: 'brush', size: 0, stroke: 1 } as const;
    applyAction(world, { ...brush, brush: 'sand', places: [first] });
    world.strokes.pop();
    undo(world);
    expect(world.terrain[first]).toBe(Terrain.sand);
    for (const place of others) expect(world.terrain[place]).toBe(Terrain.tree);
  });

  it('leaves a disaster alone that has come by itself', () => {
    const world = makeEmpty();
    start(world, 'flood');
    world.strokes.pop();
    undo(world);
    expect(world.disaster?.kind).toBe('flood');
  });

  it('works for older strokes while there is a flood', () => {
    const world = createWorld(makeSetup());
    const brush = { kind: 'brush', size: 3 } as const;
    applyAction(world, { ...brush, brush: 'water', stroke: 1, places: [at(10, 10)] });
    start(world, 'flood');
    steps(world, 250);
    applyAction(world, { ...brush, brush: 'rock', stroke: 2, places: [at(27, 20), at(10, 13)] });
    steps(world, 30);
    for (let i = 0; i < 3; i++) {
      undo(world);
      expect(findFaults(world)).toEqual([]);
      steps(world, 20);
      expect(findFaults(world)).toEqual([]);
    }
    expect(world.terrain[at(10, 10)]).toBe(Terrain.meadow);
  });
});

describe('a storm', () => {
  it('has a bolt of lightning every three to eight seconds, and only some of them start a fire', () => {
    let [bolts, fires] = [0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const world = makeEmpty({ seed, terrain: wood() });
      start(world, 'storm');
      let last = 0;
      while (world.disaster) {
        stepWorld(world);
        for (const event of world.events) {
          if (event.kind === 'fire') fires++;
          if (event.kind !== 'lightning') continue;
          expect(world.tick - last).toBeGreaterThanOrEqual(30);
          expect(world.tick - last).toBeLessThanOrEqual(80);
          expect(world.terrain[event.at]).not.toBe(Terrain.water);
          last = world.tick;
          bolts++;
        }
      }
      // The rain puts them out.
      steps(world, 300);
      expect(world.blaze).toBeNull();
    }
    expect(bolts).toBeGreaterThan(12 * 7);
    expect(fires).toBeGreaterThan(5);
    expect(fires).toBeLessThan(bolts / 3);
  });

  it('sets nothing on fire where it is wet, and nothing at all without land', () => {
    const wet = makeEmpty({ terrain: wood() });
    wet.moisture = MOST;
    start(wet, 'storm');
    expect(finish(wet).filter(({ kind }) => kind === 'fire')).toEqual([]);
    const sea = makeEmpty({ terrain: createTerrain('small', () => Terrain.water) });
    start(sea, 'storm');
    expect(finish(sea).filter(({ kind }) => kind === 'lightning')).toEqual([]);
  });

  it('can go on without rain if the user wants that', () => {
    const world = makeEmpty({ terrain: wood() });
    start(world, 'storm');
    applyAction(world, { kind: 'weather', weather: 'drought' });
    const events = finish(world);
    expect(events.some(({ kind }) => kind === 'fire')).toBe(true);
    // The drought is not from the storm.
    expect(world.weather).toBe('drought');
  });

  it('frightens those who are close to the lightning', () => {
    const world = makeEmpty();
    const [near, far] = [at(12, 10), at(50, 10)].map((place) =>
      addAnimal(world, 'deer', place, { until: 100 }),
    );
    start(world, 'storm');
    Object.assign(world.disaster ?? {}, { mark: at(10, 10), marked: world.tick, count: 1 });
    stepWorld(world);
    expect(near?.activity).toBe('escape');
    expect(near?.at).not.toBe(at(12, 10));
    expect(far?.activity).toBe('idle');
  });
});

describe('a blizzard', () => {
  it('sends animals below the trees, and tires those who are in the open', () => {
    const trees = createTerrain('small', (x, y) =>
      x > 40 && x % 3 === 0 && y % 3 === 0 ? Terrain.tree : Terrain.meadow,
    );
    const world = makeEmpty({ terrain: trees });
    const close = addAnimal(world, 'rabbit', at(37, 20));
    const [inside, open] = [at(50, 20), at(10, 20)].map((place) =>
      addAnimal(world, 'deer', place, { until: 400 }),
    );
    start(world, 'blizzard');
    steps(world, 60);
    expect(close.activity).toBe('shelter');
    expect(close.at % world.width).toBeGreaterThanOrEqual(40);
    expect(open?.food).toBeLessThan((inside?.food ?? 0) - 100);
    expect(open?.rest).toBeLessThan((inside?.rest ?? 0) - 100);
    expect(world.snow).toBeGreaterThan(400);
    finish(world);
    steps(world, 25);
    expect(close.activity).not.toBe('shelter');
  });

  it('is not worse than calm weather for a world with trees', () => {
    const losses = [false, true].map((blizzard) => {
      const world = createWorld(makeSetup({ terrain: wood() }));
      steps(world, 300);
      if (blizzard) start(world, 'blizzard');
      let dead = 0;
      for (let i = 0; i < 900; i++) {
        stepWorld(world);
        dead += world.events.filter(({ kind }) => kind === 'died').length;
      }
      return dead;
    });
    expect((losses[1] ?? 99) - (losses[0] ?? 0)).toBeLessThan(6);
  });

  it('ends when the user wants another weather', () => {
    const world = makeEmpty();
    applyAction(world, { kind: 'disaster', disaster: 'blizzard', at: 0 });
    expect(world.weather).toBe('snow');
    applyAction(world, { kind: 'weather', weather: 'drought' });
    expect(world).toMatchObject({ disaster: null, weather: 'drought' });
  });
});

describe('a flood', () => {
  it('rises from the water, goes back, and leaves fertile land', () => {
    const world = makeEmpty();
    const { terrain } = world;
    const before = terrain.slice();
    const land = before.filter((kind) => kind !== Terrain.water).length;
    start(world, 'flood');
    const levels: number[] = [];
    finish(world, () => {
      levels.push(count(world.flood));
      expect(count(world.flood) * 4).toBeLessThanOrEqual(land);
      if (world.tick % 50 === 0) expect(findFaults(world)).toEqual([]);
    });
    const most = Math.max(...levels);
    expect(most * 20).toBeGreaterThan(land);
    // It comes and goes in many small steps.
    const jumps = levels.map((level, i) => Math.abs(level - (levels[i - 1] ?? 0)));
    expect(Math.max(...jumps)).toBeLessThan(most / 3);
    expect(world.terrain).toEqual(before);
    expect(world.dug.filter((silt) => silt > 0).length).toBeGreaterThan(most / 4);
  });

  it('also fills a land without any water, and animals drink from it', () => {
    const world = makeEmpty({ terrain: createTerrain('small') });
    start(world, 'flood');
    steps(world, 300);
    const wet = count(world.flood);
    expect(wet).toBeGreaterThan(20);
    expect(wet * 4).toBeLessThanOrEqual(world.terrain.length);
    const shore = world.waterDistance.indexOf(1);
    const rabbit = addAnimal(world, 'rabbit', shore, { water: 2000 });
    steps(world, 30);
    expect(rabbit.water).toBeGreaterThan(4000);
    finish(world);
    expect(world.waterDistance.every((distance) => distance === NO_WATER)).toBe(true);
  });

  it('waits until everyone has left', () => {
    const world = createWorld(makeSetup());
    start(world, 'flood');
    let ran = 0;
    const events = finish(world, () => {
      ran += world.animals.filter(({ activity }) => activity === 'seek').length;
      if (world.tick % 25 === 0) expect(findFaults(world)).toEqual([]);
    });
    expect(ran).toBeGreaterThan(9);
    expect(events.filter(({ kind }) => kind === 'died')).toEqual([]);
  });

  it('puts out fires, and nothing grows below it', () => {
    const world = makeEmpty();
    const place = at(37, 20);
    applyAction(world, { kind: 'brush', brush: 'fire', size: 0, stroke: 1, places: [place] });
    world.plants[at(27, 20)] = 50;
    start(world, 'flood');
    steps(world, 260);
    expect(world.flood[at(27, 20)]).toBe(1);
    const grown = world.plants[at(27, 20)];
    steps(world, 100);
    expect(world.plants[at(27, 20)]).toBe(grown);
    expect(world.blaze).toBeNull();
  });
});

describe('a tornado', () => {
  it('goes with the wind until it leaves the map, and takes no more than 40 % of the trees', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const world = makeEmpty({ seed, terrain: wood() });
      const before = world.terrain.slice();
      start(world, 'tornado');
      const way: number[] = [];
      finish(world, () => way.push(world.disaster?.at ?? -1));
      const passed = new Set<number>();
      for (const here of new Set(way)) {
        if (here < 0) continue;
        const [x, y] = [here % world.width, Math.trunc(here / world.width)];
        before.forEach((kind, i) => {
          const [dx, dy] = [(i % world.width) - x, Math.trunc(i / world.width) - y];
          if (kind === Terrain.tree && Math.abs(dx) <= 1 && Math.abs(dy) <= 1) passed.add(i);
        });
      }
      const fallen = count(world.terrain, Terrain.fallen);
      expect(fallen).toBeGreaterThan(0);
      expect(fallen / passed.size).toBeLessThanOrEqual(0.4);
      expect(world.terrain.every((kind, i) => kind === before[i] || passed.has(i))).toBe(true);
    }
  });

  it('carries animals away, but never to a place without a way back', () => {
    let carried = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const world = makeEmpty({
        seed,
        // A narrow meadow between rocks.
        terrain: createTerrain('small', (_, y) => (y > 8 && y < 13 ? 0 : Terrain.rock)),
      });
      const deer = addAnimal(world, 'deer', at(32, 10), { until: 100 });
      start(world, 'tornado');
      stepWorld(world);
      if (deer.activity === 'blown') carried++;
      steps(world, 40);
      expect(isWalkable(cell(world.terrain, deer.at))).toBe(true);
      expect(findFaults(world)).toEqual([]);
    }
    expect(carried).toBe(20);
  });

  it('does nothing to fish, and passes over a den', () => {
    const world = makeEmpty();
    const fish = addAnimal(world, 'fish', at(32, 20), { until: 100 });
    const bear = addAnimal(world, 'bear', at(27, 20), { until: 100, activity: 'hibernate' });
    for (const place of [at(32, 20), at(27, 20)]) {
      start(world, 'tornado', place);
      stepWorld(world);
    }
    expect([fish.activity, bear.activity]).toEqual(['idle', 'hibernate']);
  });
});

describe('a quake', () => {
  const rocks = () =>
    makeEmpty({
      terrain: createTerrain('small', (x, y) => (x % 5 === 0 && y % 5 === 0 ? Terrain.rock : 0)),
    });

  it('lasts six seconds, moves up to four rocks, and leaves cracks that close again', () => {
    const world = rocks();
    const before = world.terrain.slice();
    start(world, 'quake');
    expect(world.disaster?.until).toBe(60);
    const cracked = world.cracks.filter((depth) => depth === MAX_CRACK).length;
    expect(cracked).toBeGreaterThan(9);
    finish(world);
    const moved = before.filter((kind, i) => kind !== world.terrain[i]).length;
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThanOrEqual(8);
    expect(count(world.terrain, Terrain.rock)).toBe(count(before, Terrain.rock));
    steps(world, 1000);
    expect(world.cracks.every((depth) => depth === 0)).toBe(true);
  });

  it('frightens animals around it, and no rock falls on anyone', () => {
    const world = rocks();
    const [near, far] = [at(33, 11), at(32 + QUAKE_REACH + 2, 11)].map((place) =>
      addAnimal(world, 'deer', place, { until: 70 }),
    );
    start(world, 'quake');
    stepWorld(world);
    expect(near?.activity).toBe('escape');
    expect(far?.activity).toBe('idle');
    finish(world);
    expect(findFaults(world)).toEqual([]);
  });
});

describe('disasters by themselves', () => {
  /** When they came, in a world where nothing else happens. That is much faster. */
  const wait = (world: World, ticks: number) => {
    const found: { tick: number; kind: DisasterKind; at: number | null }[] = [];
    for (let i = 0; i < ticks; i++) {
      world.tick++;
      world.events = [];
      passDisaster(world, tickKey(world.seed, world.tick));
      for (const event of world.events) {
        if (event.kind === 'disaster')
          found.push({ tick: world.tick, kind: event.disaster, at: event.at });
      }
    }
    return found;
  };

  it('come now and then, not to a young world, and only with the setting for it', () => {
    const all = [1, 2, 3].flatMap((seed) => {
      const found = wait(makeEmpty({ seed }), 30_000);
      found.forEach(({ tick }, i) => {
        expect(tick).toBeGreaterThanOrEqual(3600);
        expect(tick - (found[i - 1]?.tick ?? 0)).toBeGreaterThan(3000);
      });
      return found;
    });
    expect(all.length).toBeGreaterThan(4);
    expect(all.length).toBeLessThan(25);
    expect(new Set(all.map(({ kind }) => kind)).size).toBeGreaterThan(2);
    const settings = { ...DEFAULT_SETTINGS, arrivals: 0, disasters: 0 };
    expect(wait(makeEmpty({ settings }), 30_000)).toEqual([]);
  });

  it('bring tornados from where the wind comes from, so that they cross the map', () => {
    // Nothing can burn on sand, and a fire would keep others away.
    const terrain = createTerrain('small', () => Terrain.sand);
    for (let direction = 0; direction < 8; direction++) {
      let start = -1;
      for (let seed = 1; start < 0 && seed < 30; seed++) {
        const world = makeEmpty({ seed, terrain });
        world.windDirection = direction;
        for (const { kind, at } of wait(world, 24_000)) if (kind === 'tornado') start = at ?? -1;
        if (start < 0) continue;
        expect(stepFrom(world, start, (direction + 4) % 8), `${direction}`).toBe(-1);
        expect(stepFrom(world, start, direction), `${direction}`).toBeGreaterThanOrEqual(0);
      }
      expect(start).toBeGreaterThanOrEqual(0);
    }
  });
});
