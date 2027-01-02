import { describe, expect, it } from 'vitest';
import {
  Terrain,
  createTerrain,
  createWorld,
  fingerprint,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type Brush,
} from '../sim/index.ts';
import { animals, at, findFaults, makeSetup } from '../sim/testing.ts';
import { Keeper } from './keeper.ts';
import type { Deed, FromKeeper, Wish } from './protocol.ts';
import { isWelcome, makeKeeper } from './testing.ts';

const draw = (brush: Brush, ...places: number[]): Wish => ({
  kind: 'brush',
  brush,
  size: 0,
  places,
});
const MINUTE = 60_000;
const print = (keeper: Keeper) => fingerprint(restoreWorld(keeper.save(0).world));
const deeds = (messages: FromKeeper[]) =>
  messages.filter((message): message is Deed => message.type === 'deed');
/** The answer in short: what was refused, and for how long. */
const answer = (messages: FromKeeper[]) => {
  const last = messages.at(-1);
  if (last?.type === 'refused') return last.wait > 0 ? `${last.reason} ${last.wait}` : last.reason;
  return last?.type === 'bye' ? `bye ${last.reason}` : last?.type;
};
/** Lets time pass without a hurry: the world never makes up for more than 20 seconds at once. */
const pass = (keeper: Keeper, from: number, to: number) => {
  for (let now = from; now < to; now += 10_000) keeper.advance(now);
  keeper.advance(to);
};

describe('the keeper', () => {
  it('shows the world to whoever says hello, by a clean name', () => {
    const { keeper, enter, hear } = makeKeeper();
    const ada = enter('  Ada\u202E\n Lovelace, countess of somewhere ', 1000);
    const [welcome, ...rest] = hear(ada);
    if (!isWelcome(welcome)) throw new Error('no welcome');
    expect(rest).toEqual([]);
    expect(welcome).toMatchObject({ who: ada, name: 'Ada Lovelace, counte', seq: 0, people: 1 });
    expect(fingerprint(restoreWorld(welcome.world))).toBe(print(keeper));
    const [first, second] = [enter('Görkem', 1000), enter('gorkem', 1000)];
    expect(hear(first)[0]).toMatchObject({ name: 'Görkem' });
    expect(hear(second)[0]).toMatchObject({ name: 'gorkem 2' });
    expect(keeper.people).toBe(3);
  });

  it('lets a page take the place of its own lost connection, and nobody else', () => {
    const { keeper, enter, say, hear } = makeKeeper();
    const page = 'a'.repeat(32);
    const greet = (name: string, more: { page?: string }) => {
      const who = keeper.join('home', 0) as number;
      say(who, { type: 'hello', protocol: 1, engine: 2, name, ...more }, 0);
      const [first] = hear(who);
      return [who, isWelcome(first) ? first.name : first?.type] as const;
    };
    const [lost, name] = greet('Ada', { page });
    expect(name).toBe('Ada');
    const other = enter('Mert', 0);
    expect(hear(other)[0]).toMatchObject({ name: 'Mert' });
    expect(greet('Ada', { page })[1]).toBe('Ada');
    expect(hear(lost)).toContainEqual({ type: 'bye', reason: 'silent' });
    expect(keeper.people).toBe(2);
    // Two people can have the same name and the same address.
    expect(greet('Ada', { page: 'b'.repeat(32) })[1]).toBe('Ada 2');
    expect(greet('Ada', {})[1]).toBe('Ada 3');
    expect(greet('Ada', {})[1]).toBe('Ada 4');
    // What only the page should know is not told to anyone.
    expect(JSON.stringify(hear(other))).not.toContain(page);
  });

  it('has forgotten old names also when nobody was there to see it', () => {
    const { keeper, enter, wish, hear } = makeKeeper();
    wish(enter('Ada', 0), draw('rock', at(5, 5)), 0);
    keeper.leave(1, 0);
    const late = 8 * 24 * 60 * MINUTE;
    const [welcome] = hear(enter('Mert', late));
    if (!isWelcome(welcome)) throw new Error('no welcome');
    expect(welcome.notes).toMatchObject([{ name: '', doing: { brush: 'rock' } }]);
  });

  it('tells whoever comes how long to wait', () => {
    const { enter, wish, hear } = makeKeeper();
    const ada = enter('Ada', 0, 'home');
    expect(hear(ada)[0]).toMatchObject({ waits: { weather: 0, disaster: 0, own: MINUTE } });
    wish(ada, { kind: 'weather', weather: 'rain' }, 0);
    for (let now = 0; now < MINUTE; now += 10_000) enter('Mert', now);
    wish(ada, { kind: 'disaster', disaster: 'quake', at: at(5, 5) }, MINUTE);
    const [sister] = hear(enter('Ece', MINUTE, 'home'));
    expect(sister).toMatchObject({
      waits: { weather: 450, disaster: 600 + 3000, own: 15 * MINUTE },
    });
    expect(hear(enter('Can', MINUTE, 'elsewhere'))[0]).toMatchObject({ waits: { own: MINUTE } });
  });

  it('lets nobody in without a name, without a hello or with another version', () => {
    const { keeper, said, say } = makeKeeper();
    const reasons = [
      { type: 'hello', protocol: 1, engine: 2, name: '\u200D ' },
      { type: 'hello', protocol: 1, engine: 2, name: 'F.U.C.K' },
      { type: 'resync' },
      { type: 'hello', protocol: 1, engine: 1, name: 'Ada' },
      { type: 'hello', protocol: 9, engine: 2, name: 'Ada' },
      { type: 'rubbish' },
    ].map((message, index) => {
      const who = keeper.join(`address ${index}`, 0) as number;
      say(who, message as never, 0);
      // Nothing is heard from someone who had to go.
      say(who, { type: 'hello', protocol: 1, engine: 2, name: 'Ada' }, 0);
      return said.splice(0).map(({ to, message: bye }) => to === who && bye);
    });
    expect(reasons).toEqual(
      ['name', 'rude', 'broken', 'outdated', 'ahead', 'broken'].map((reason) => [
        { type: 'bye', reason },
      ]),
    );
    expect(keeper.people).toBe(0);
  });

  it('lets those go who never say hello, and no world moves for them', () => {
    const { keeper, hear, enter } = makeKeeper();
    const silent = keeper.join('somewhere', 0) as number;
    keeper.advance(5000);
    expect(keeper.save(0).world.tick).toBe(0);
    keeper.dismissSilent(5999);
    expect(hear(silent)).toEqual([]);
    const ada = enter('Ada', 5999);
    hear(ada);
    keeper.beat(6000);
    expect(hear(silent)).toEqual([{ type: 'bye', reason: 'silent' }]);
    expect(answer(hear(ada))).toBe('beat');
  });

  it('moves on with the time, but stands still while nobody is there', () => {
    const { keeper, enter } = makeKeeper();
    const tick = () => keeper.save(0).world.tick;
    keeper.advance(50_000);
    expect(tick()).toBe(0);
    const ada = enter('Ada', 60_000);
    keeper.advance(61_050);
    expect(tick()).toBe(10);
    keeper.advance(61_100);
    expect(tick()).toBe(11);
    // A clock that is set back does not stop the world.
    keeper.advance(1000);
    keeper.advance(1100);
    expect(tick()).toBe(12);
    keeper.leave(ada, 1200);
    keeper.leave(ada, 1200);
    keeper.advance(500_000);
    expect(tick()).toBe(13);
    enter('Ayşe', 900_000);
    keeper.advance(900_100);
    expect(tick()).toBe(14);
    // After a long break, it does not hurry after the time.
    keeper.advance(2_000_000);
    expect(tick()).toBe(214);
    keeper.advance(2_000_100);
    expect(tick()).toBe(215);
  });

  it('tells everyone what happens, when, in which order and who did it', () => {
    const { keeper, enter, wish, hear } = makeKeeper();
    const [ada, mert] = [enter('Ada'), enter('Mert')];
    hear(ada);
    hear(mert);
    wish(ada, draw('water', 5, 6), 500);
    wish(mert, { kind: 'weather', weather: 'rain' }, 500);
    wish(mert, draw('wolf', at(9, 9), at(10, 9), at(11, 9)), 1200);
    const heard = hear(ada);
    expect(heard).toEqual(hear(mert));
    expect(
      deeds(heard).map(({ seq, tick, name, n, count }) => [seq, tick, name, n, count]),
    ).toEqual([
      [1, 5, 'Ada', 1, 2],
      [2, 5, 'Mert', 1, 0],
      [3, 12, 'Mert', 2, 3],
    ]);
    expect(deeds(heard)[0]?.action).toEqual({ ...draw('water', 5, 6), stroke: 1 });
    keeper.beat(8000);
    expect(hear(mert)).toEqual([
      { type: 'beat', seq: 3, tick: 80, print: print(keeper), people: 2, isPaused: false },
    ]);
  });

  it('hears each wish only once', () => {
    const { say, enter, hear } = makeKeeper();
    const ada = enter('Ada');
    hear(ada);
    const again = { type: 'act', n: 3, wish: draw('water', 5) } as const;
    for (const message of [again, again, { ...again, n: 2 }]) say(ada, message, 0);
    expect(hear(ada)).toHaveLength(1);
  });

  it('refuses what is broken, too large or without any effect, and leaves no trace of it', () => {
    const { keeper, enter, wish, hear } = makeKeeper();
    const before = print(keeper);
    const spots = (count: number) =>
      Array.from({ length: count }, (_, i) => at(4 + (i % 8) * 7, 5 + Math.trunc(i / 8) * 9));
    const wishes: Wish[] = [
      draw('meadow', 5),
      draw('deer', at(30, 20)),
      { kind: 'calm' },
      { kind: 'undo' },
      { kind: 'weather', weather: 'clear' },
      { kind: 'brush', brush: 'sand', size: 3, places: spots(12) },
      draw('rabbit', 1, 2, 3, 4, 5, 6),
      { kind: 'brush', brush: 'fire', size: 1, places: [1] },
      draw('fire', 1, 2, 3, 4),
      draw('sand', 64 * 40),
      { kind: 'disaster', disaster: 'quake', at: 64 * 40 },
    ];
    const answers = wishes.map((one, index) => {
      const who = enter(`Ada ${index}`, index * 1000);
      wish(who, one, index * 1000);
      const said = answer(hear(who));
      keeper.leave(who, index * 1000);
      return said;
    });
    expect(answers).toEqual([
      ...Array<string>(5).fill('nothing'),
      ...Array<string>(4).fill('large'),
      'broken',
      'broken',
    ]);
    expect(print(keeper)).toBe(before);
  });
});

describe('a visitor who wants too much', () => {
  it('can draw five times in a row, and then once in six seconds', () => {
    const { enter, wish, hear } = makeKeeper();
    const ada = enter('Ada');
    const attempt = (place: number, now: number) => {
      wish(ada, draw('water', place), now);
      return answer(hear(ada));
    };
    expect([1, 2, 3, 4, 5, 6].map((place) => attempt(place, 0))).toEqual([
      ...Array<string>(5).fill('deed'),
      'busy 6',
    ]);
    expect(attempt(7, 5000)).toBe('busy 1');
    expect(attempt(8, 6000)).toBe('deed');
    expect(attempt(9, 6000)).toBe('busy 6');
    expect([60_000, 60_000].map((now, i) => attempt(20 + i, now))).toEqual(['deed', 'deed']);
  });

  it('shares the speed of the world with all others', () => {
    const { enter, wish, hear } = makeKeeper();
    const many = Array.from({ length: 8 }, (_, i) => enter(`Ada ${i}`));
    many.forEach((who, index) => {
      wish(who, draw('water', index));
    });
    expect(many.map((who) => answer(hear(who).filter(({ type }) => type === 'refused')))).toEqual([
      ...Array<undefined>(6).fill(undefined),
      'crowded 1',
      'crowded 1',
    ]);
  });

  it('is warned after broken messages, then has to go, and cannot come back at once', () => {
    const { keeper, enter, hear } = makeKeeper();
    const ada = enter('Ada', 0, 'home');
    const break_ = () => {
      keeper.receive(ada, '{', 0);
      return answer(hear(ada));
    };
    expect([1, 2, 3, 4].map(break_)).toEqual(['broken', 'broken', 'broken', 'bye broken']);
    expect(answer(hear(enter('Ada', 59_000, 'home')))).toBe('bye flood');
    expect(answer(hear(enter('Ada', 59_000, 'elsewhere')))).toBe('welcome');
    const again = enter('Ada', 60_000, 'home');
    expect(answer(hear(again))).toBe('welcome');
    // The second time takes longer.
    for (let i = 0; i < 4; i++) keeper.receive(again, '{', 60_000);
    expect(answer(hear(enter('Ada', 179_000, 'home')))).toBe('bye flood');
    expect(answer(hear(enter('Ada', 180_000, 'home')))).toBe('welcome');
  });

  it('has to go when messages never end, or when the world is fetched again and again', () => {
    const { enter, say, hear } = makeKeeper();
    const [ada, mert] = [enter('Ada'), enter('Mert')];
    for (let i = 0; i < 31; i++) say(ada, { type: 'act', n: 0, wish: { kind: 'undo' } }, 0);
    expect(answer(hear(ada))).toBe('bye flood');
    for (let i = 0; i < 4; i++) say(mert, { type: 'resync' }, 0);
    expect(answer(hear(mert))).toBe('welcome');
    say(mert, { type: 'resync' }, 0);
    expect(answer(hear(mert))).toBe('bye flood');
  });

  it('only gets so many places, in all and from the same address', () => {
    const { enter, hear, keeper } = makeKeeper();
    const home = Array.from({ length: 6 }, (_, i) => enter(`Ada ${i}`, 0, 'home'));
    expect(home.map((who) => answer(hear(who).slice(0, 1)))).toEqual([
      ...Array<string>(5).fill('welcome'),
      'bye many',
    ]);
    for (let i = 0; i < 95; i++) enter(`Mert ${i}`, 0);
    expect(keeper.people).toBe(100);
    expect(answer(hear(enter('Ayşe')))).toBe('bye full');
    keeper.leave(home[0] as number, 0);
    expect(answer(hear(enter('Ayşe')))).toBe('welcome');
  });
});

describe('weather and disasters in a shared world', () => {
  const quake: Wish = { kind: 'disaster', disaster: 'quake', at: 3 };
  const rain: Wish = { kind: 'weather', weather: 'rain' };

  it('need patience: for newcomers, for the same one, and for all', () => {
    const { keeper, enter, wish, hear } = makeKeeper({ animals: animals({}) });
    const ada = enter('Ada', 0, 'home');
    const mert = enter('Mert');
    const attempt = (who: number, one: Wish, now: number) => {
      hear(who);
      wish(who, one, now);
      return answer(hear(who));
    };
    expect(attempt(ada, quake, 1000)).toBe('soon 59');
    pass(keeper, 1000, MINUTE);
    expect(attempt(ada, quake, MINUTE)).toBe('deed');
    expect(attempt(mert, { kind: 'calm' }, MINUTE + 1000)).toBe('soon 19');
    expect(attempt(mert, draw('fire', at(5, 5)), MINUTE + 1000)).toBe('soon 299');
    expect(attempt(mert, { kind: 'weather', weather: 'drought' }, MINUTE + 1000)).toBe('soon 299');
    pass(keeper, MINUTE, 7 * MINUTE);
    // Leaving and coming back does not help.
    keeper.leave(ada, 7 * MINUTE);
    const again = enter('Ada', 7 * MINUTE, 'home');
    pass(keeper, 7 * MINUTE, 8 * MINUTE + 1000);
    expect(attempt(again, quake, 8 * MINUTE + 1000)).toBe('soon 479');
    expect(attempt(mert, draw('fire', at(5, 5)), 8 * MINUTE + 1000)).toBe('deed');
    expect(attempt(mert, draw('fire', at(5, 6)), 8 * MINUTE + 2000)).toMatch(/^soon \d{3}$/);
  });

  it('change at most once in 45 seconds, and a disaster can be seen before it ends', () => {
    const { keeper, enter, wish, hear } = makeKeeper({ animals: animals({}) });
    const ada = enter('Ada');
    const attempt = (one: Wish, now: number) => {
      hear(ada);
      wish(ada, one, now);
      return answer(hear(ada));
    };
    expect(attempt(rain, 0)).toBe('deed');
    expect(attempt(rain, 0)).toBe('nothing');
    expect(attempt({ kind: 'weather', weather: 'snow' }, 5000)).toBe('soon 40');
    pass(keeper, 5000, MINUTE);
    expect(attempt({ kind: 'weather', weather: 'snow' }, MINUTE)).toBe('deed');
    pass(keeper, MINUTE, 2 * MINUTE);
    expect(attempt({ kind: 'disaster', disaster: 'blizzard', at: 0 }, 2 * MINUTE)).toBe('deed');
    // Sunshine would end a blizzard too.
    expect(attempt({ kind: 'weather', weather: 'clear' }, 2 * MINUTE + 5000)).toBe('soon 15');
    pass(keeper, 2 * MINUTE + 5000, 2 * MINUTE + 20_000);
    expect(attempt({ kind: 'calm' }, 2 * MINUTE + 20_000)).toBe('deed');
    expect(attempt({ kind: 'calm' }, 2 * MINUTE + 21_000)).toBe('nothing');
  });
});

describe('the balance of a shared world', () => {
  const shore = (cells: number, kind: number) =>
    createTerrain('small', (x, y) => (y * 64 + x < cells ? kind : Terrain.meadow));
  const block = (from: number): Wish => ({
    kind: 'brush',
    brush: 'meadow',
    size: 0,
    places: Array.from({ length: 40 }, (_, i) => from + i),
  });
  const attempt = (terrain: Uint8Array, one: Wish, counts = {}) => {
    const { keeper, enter, wish, hear } = makeKeeper({ terrain, animals: animals(counts) });
    const before = print(keeper);
    const ada = enter('Ada');
    wish(ada, one);
    const said = answer(hear(ada));
    if (said !== 'deed') expect(print(keeper)).toBe(before);
    return said;
  };
  const percent = (share: number) => Math.round((64 * 40 * share) / 100);

  it('keeps enough water, woods and green land, but lets everyone make it better', () => {
    const { water, tree, rock } = Terrain;
    const paint = (brush: Brush) => ({ ...block(2000), brush }) as Wish;
    expect(attempt(shore(percent(35), water), paint('water'))).toBe('flooded');
    expect(attempt(shore(percent(30), water), paint('water'))).toBe('deed');
    expect(attempt(shore(percent(8), water), block(0))).toBe('dry');
    expect(attempt(shore(percent(3), water), paint('water'))).toBe('deed');
    expect(attempt(shore(percent(4), tree), block(0))).toBe('cleared');
    expect(attempt(shore(percent(30), rock), paint('sand'))).toBe('barren');
    expect(attempt(shore(percent(50), rock), block(0))).toBe('deed');
  });

  it('never has too many animals, or too few of one kind', () => {
    const meadow = shore(0, 0);
    const remove: Wish = { kind: 'brush', brush: 'remove', size: 3, places: [at(20, 20)] };
    const place = draw('wolf', 1);
    expect(attempt(meadow, place, { rabbit: 400 })).toBe('deed');
    expect(attempt(meadow, place, { rabbit: 510 })).toBe('full');
    expect(attempt(meadow, place, { wolf: 30 })).toBe('full');
    const crowd = (count: number, all: number) => {
      const made = makeKeeper({ animals: animals({}) });
      const world = createWorld(makeSetup({ animals: animals({ deer: all }) }));
      const setting = takeSnapshot(world);
      made.keeper.replace(
        {
          ...setting,
          animals: setting.animals.map((one, index) => ({
            ...one,
            ...(index < count
              ? { at: at(20, 20), from: at(20, 20) }
              : { at: at(50, 5), from: at(50, 5) }),
          })),
        },
        0,
      );
      const ada = made.enter('Ada');
      made.wish(ada, remove);
      return answer(made.hear(ada));
    };
    expect([crowd(5, 9), crowd(6, 20), crowd(3, 6)]).toEqual(['deed', 'large', 'rare']);
  });
});

describe('an undo in a shared world', () => {
  it('takes back only the own last stroke, and only what is still as it was left', () => {
    const { keeper, enter, wish, hear } = makeKeeper({ animals: animals({}) });
    const [ada, mert] = [enter('Ada'), enter('Mert')];
    const ground = (place: number) => keeper.save(0).world.terrain[place];
    wish(ada, draw('rock', 1));
    wish(ada, draw('bush', 2, 3));
    wish(mert, draw('sand', 3, 4));
    hear(mert);
    wish(ada, { kind: 'undo' }, 1000);
    expect([1, 2, 3, 4].map(ground)).toEqual([
      Terrain.rock,
      Terrain.meadow,
      Terrain.sand,
      Terrain.sand,
    ]);
    const [deed] = deeds(hear(mert));
    expect(deed).toMatchObject({ count: 1, undoes: 2 });
    expect(deed?.action).toEqual({
      kind: 'mend',
      cells: [{ at: 2, kind: Terrain.meadow, plants: expect.any(Number) as number }],
      taken: [],
      returned: [],
    });
    // What was taken back is not worth a note any more.
    expect(keeper.save(0).notes.map(({ seq }) => seq)).toEqual([1, 3]);
    hear(ada);
    wish(ada, { kind: 'undo' }, 1000);
    expect(answer(hear(ada))).toBe('nothing');
  });

  it('takes animals away again, and brings back those that were removed', () => {
    const { keeper, enter, wish } = makeKeeper({ animals: animals({}) });
    const ada = enter('Ada');
    const ids = () => keeper.save(0).world.animals.map(({ id }) => id);
    wish(ada, draw('deer', ...[5, 6, 7, 8, 9].map((x) => at(x, 5))));
    wish(ada, draw('bear', at(50, 30)));
    wish(ada, { kind: 'undo' });
    expect(ids()).toEqual([1, 2, 3, 4, 5]);
    wish(ada, draw('remove', at(5, 5)));
    expect(ids()).toEqual([2, 3, 4, 5]);
    wish(ada, { kind: 'undo' });
    expect(ids()).toEqual([1, 2, 3, 4, 5]);
    expect(findFaults(restoreWorld(keeper.save(0).world))).toEqual([]);
  });

  it('is not there for a fire: what is burnt is burnt', () => {
    const { keeper, enter, wish, hear } = makeKeeper({ animals: animals({}) });
    const ada = enter('Ada');
    pass(keeper, 0, MINUTE);
    wish(ada, draw('rock', 2), MINUTE);
    wish(ada, draw('fire', at(20, 20)), MINUTE);
    expect(answer(hear(ada))).toBe('deed');
    wish(ada, { kind: 'undo' }, MINUTE);
    expect(answer(hear(ada))).toBe('nothing');
  });
});

describe('a kept world', () => {
  it('goes on from where it was, also in another keeper', () => {
    const { keeper, enter, wish } = makeKeeper();
    const ada = enter('Ada');
    wish(ada, draw('water', 5, 6, 7), 3000);
    keeper.leave(ada, 5000);
    const kept = structuredClone(keeper.save(5000));
    expect(kept).toMatchObject({ seq: 1, isPaused: false, nextWeather: 0 });
    expect(kept.notes).toMatchObject([
      { seq: 1, tick: 30, time: 3000, name: 'Ada', at: 6, doing: { brush: 'water', count: 3 } },
    ]);
    const next = new Keeper(kept, () => undefined);
    const mert = next.join('there', 70_000) as number;
    const hello = JSON.stringify({ type: 'hello', protocol: 1, engine: 2, name: 'Mert' });
    next.receive(mert, hello, 70_000);
    next.advance(71_000);
    const same = restoreWorld(kept.world);
    while (same.tick < 60) stepWorld(same);
    expect(print(next)).toBe(fingerprint(same));
    // The names of those who were there do not stay forever.
    expect(next.save(8 * 24 * 60 * MINUTE).notes).toMatchObject([{ name: '', at: 6 }]);
  });

  it('can be stopped, set back and cleaned by its owner', () => {
    const { keeper, enter, wish, hear } = makeKeeper();
    const ada = enter('Ada');
    const before = keeper.save(0).world;
    wish(ada, draw('water', 5), 1000);
    hear(ada);
    keeper.pause(true, 2000);
    expect(hear(ada)).toMatchObject([{ type: 'beat', tick: 20, isPaused: true }]);
    wish(ada, draw('water', 6), 3000);
    expect(answer(hear(ada))).toBe('paused');
    keeper.beat(4000);
    expect(hear(ada)).toMatchObject([{ type: 'beat', tick: 20 }]);
    expect(keeper.save(4000).isPaused).toBe(true);
    keeper.pause(false, 5000);
    hear(ada);
    keeper.replace(before, 6000);
    expect(hear(ada)).toMatchObject([{ type: 'welcome', seq: 2, world: { tick: 0 } }]);
    wish(ada, { kind: 'undo' }, 6000);
    expect(answer(hear(ada))).toBe('nothing');
    hear(ada);
    keeper.clearNotes(6000);
    // Nobody can read them any more, also not those who are there.
    expect(hear(ada)).toMatchObject([{ type: 'welcome', notes: [] }]);
    expect(keeper.save(0).notes).toEqual([]);
    wish(ada, draw('water', 6), 6500);
    expect(deeds(hear(ada))[0]).toMatchObject({ seq: 3, tick: 5 });
  });

  it('can only be looked at, and later not even that, when the day is used up', () => {
    const { keeper, enter, wish, hear } = makeKeeper();
    const ada = enter('Ada');
    keeper.limit('watch', 0);
    wish(ada, draw('water', 5));
    expect(answer(hear(ada))).toBe('quota');
    keeper.limit('closed', 0);
    expect(hear(ada)).toEqual([{ type: 'bye', reason: 'quota' }]);
    expect(answer(hear(enter('Mert')))).toBe('bye quota');
    keeper.limit('open', 0);
    expect(answer(hear(enter('Mert')))).toBe('welcome');
  });
});
