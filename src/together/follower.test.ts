import { describe, expect, it } from 'vitest';
import {
  applyAction,
  fingerprint,
  restoreWorld,
  stepWorld,
  type World,
  type WorldEvent,
} from '../sim/index.ts';
import { at, makeSetup } from '../sim/testing.ts';
import { Follower, type News } from './follower.ts';
import { DELAY, MAX_AHEAD, MAX_DELAY, Pace } from './pace.ts';
import type { Wish } from './protocol.ts';
import { isWelcome, makeKeeper } from './testing.ts';
import { Timeline } from './timeline.ts';

const pond: Wish = { kind: 'brush', brush: 'water', size: 1, places: [at(5, 5)] };

describe('the pace of a visitor', () => {
  it('stays a little behind the keeper, and never jumps', () => {
    const pace = new Pace(100, 0);
    expect(pace.advance(0)).toBe(100 - DELAY);
    let last = pace.advance(1000);
    expect(last).toBe(105);
    for (let now = 1100; now <= 9000; now += 100) {
      const next = pace.advance(now);
      expect(next - last).toBeGreaterThanOrEqual(0);
      expect(next - last).toBeLessThanOrEqual(2);
      last = next;
    }
    expect(last).toBe(185);
  });

  it('is where it should be at once after a long sleep', () => {
    const pace = new Pace(0, 0);
    pace.hear(2000, 200_000);
    expect(pace.advance(200_000)).toBe(2000 - pace.delay);
  });

  it('waits when there is no news', () => {
    const pace = new Pace(100, 0);
    for (let now = 0; now <= 60_000; now += 100) pace.advance(now);
    expect(pace.advance(60_000)).toBe(100 + MAX_AHEAD);
    pace.hear(700, 60_000);
    for (let now = 60_000; now <= 90_000; now += 100) pace.advance(now);
    expect(pace.advance(90_000)).toBe(700 + MAX_AHEAD);
  });

  it('stops where the keeper has stopped, and goes on from there', () => {
    const pace = new Pace(100, 0);
    pace.advance(1000);
    pace.hold(112, 1200);
    for (let now = 1300; now <= 60_000; now += 100) pace.advance(now);
    expect(pace.advance(60_000)).toBe(112);
    pace.hear(112, 60_000);
    expect(pace.advance(60_100)).toBe(112);
    for (let now = 60_200; now <= 65_000; now += 100) pace.advance(now);
    expect(pace.advance(65_000)).toBe(162 - DELAY);
  });

  it('gives a bad connection more time, and takes it back later', () => {
    const pace = new Pace(0, 0);
    pace.hear(2, 1000);
    expect(pace.delay).toBeCloseTo(9);
    pace.hear(10, 9000);
    expect(pace.delay).toBe(MAX_DELAY);
    for (let i = 1; i < 300; i++) pace.hear(90 + i, 9000 + i * 100);
    expect(pace.delay).toBe(DELAY);
  });
});

describe('a timeline', () => {
  it('reports each event once, also if it goes back in time', () => {
    const { keeper } = makeKeeper();
    const timeline = new Timeline(keeper.save(0).world);
    const seen: WorldEvent[] = [];
    for (let i = 0; i < 90; i++) {
      // All of this is heard too late.
      if (i === 50) {
        timeline.add({ kind: 'deed', tick: 42, action: { kind: 'weather', weather: 'rain' } });
        timeline.add({
          kind: 'deed',
          tick: 45,
          action: { kind: 'disaster', disaster: 'quake', at: at(9, 9) },
        });
      }
      seen.push(...timeline.step());
    }
    expect(timeline.returns).toBe(1);
    const count = (kind: string) => seen.filter((event) => event.kind === kind).length;
    expect([count('weather'), count('disaster')]).toEqual([1, 1]);

    const same = restoreWorld(keeper.save(0).world);
    while (same.tick < 90) {
      if (same.tick === 42) applyAction(same, { kind: 'weather', weather: 'rain' });
      if (same.tick === 45) {
        applyAction(same, { kind: 'disaster', disaster: 'quake', at: at(9, 9) });
      }
      stepWorld(same);
    }
    expect(fingerprint(timeline.world)).toBe(fingerprint(same));
  });
});

/** A visitor right beside the keeper: whatever it says can be passed on, held back or changed. */
function visit() {
  const made = makeKeeper();
  const who = made.keeper.join('here', 0) as number;
  const news: News[] = [];
  const asked: string[] = [];
  const follower = new Follower(
    (data) => asked.push(data),
    (one) => news.push(one),
  );
  const flush = (now: number, change = (message: unknown) => message) => {
    for (const data of asked.splice(0)) made.keeper.receive(who, data, now);
    for (const message of made.hear(who)) {
      follower.receive({ ok: true, value: change(message) as typeof message }, now);
    }
  };
  const kinds = () => news.splice(0).map(({ kind }) => kind);
  follower.hello('Ada');
  return { ...made, who, follower, news, asked, flush, kinds };
}

describe('a follower', () => {
  it('has nothing to see and nothing to say before the welcome', () => {
    const { follower, flush, news } = visit();
    expect(follower.world).toBeUndefined();
    expect(follower.advance(100)).toEqual([]);
    expect(follower.wish(pond)).toBeNull();
    flush(200);
    expect(news).toEqual([
      {
        kind: 'welcome',
        who: 1,
        name: 'Ada',
        notes: [],
        waits: { weather: 0, disaster: 0, own: 60_000 },
      },
      { kind: 'people', count: 1 },
    ]);
    // Nobody was there, so no time has passed.
    expect(follower.world?.tick).toBe(0);
    expect(follower.wish(pond)).toBe(1);
  });

  it('sees its own stroke as soon as the keeper agrees, and hears why if it does not', () => {
    const { follower, flush, news, keeper } = visit();
    flush(0);
    news.splice(0);
    follower.wish(pond);
    follower.wish(pond);
    flush(300);
    expect(news).toMatchObject([
      { kind: 'deed', deed: { who: 1, n: 1, tick: 3 } },
      { kind: 'refused', n: 2, reason: 'nothing' },
    ]);
    for (let now = 300; now <= 3000; now += 50) follower.advance(now);
    const world = follower.world as World;
    expect(world.terrain[at(5, 5)]).toBe(1);
    keeper.advance(3000);
    const same = restoreWorld(keeper.save(0).world);
    expect(world.tick).toBeLessThan(same.tick);
    while (world.tick < same.tick) stepWorld(world);
    expect(fingerprint(world)).toBe(fingerprint(same));
  });

  it('ignores what comes twice, and asks again when something is missing', () => {
    const { follower, flush, wish, who, hear, kinds, asked, keeper } = visit();
    flush(0);
    wish(who, pond, 100);
    wish(who, { kind: 'weather', weather: 'rain' }, 200);
    keeper.beat(300);
    const [first, second, beat] = hear(who);
    if (!first || !second || !beat) throw new Error('too little was said');
    const receive = (message: typeof first) => {
      follower.receive({ ok: true, value: message }, 300);
    };
    kinds();
    receive(first);
    receive(first);
    expect(kinds()).toEqual(['deed']);
    receive(beat);
    expect(kinds()).toEqual(['lost']);
    // Nothing more is understood until the world has come again.
    receive(second);
    expect(kinds()).toEqual([]);
    expect(asked).toEqual(['{"type":"resync"}']);
    flush(400);
    expect(kinds()).toEqual(['welcome', 'people']);
    receive(second);
    receive(beat);
    expect(kinds()).toEqual([]);
    wish(who, { ...pond, places: [at(9, 9)] }, 500);
    wish(who, { ...pond, places: [at(19, 9)] }, 600);
    receive(hear(who)[1] as typeof first);
    expect(kinds()).toEqual(['lost']);
  });

  it('asks again when a message is broken or from the past', () => {
    const { follower, flush, kinds, wish, who } = visit();
    flush(1000);
    follower.receive({ ok: false, problem: 'broken' }, 1000);
    flush(1000);
    expect(kinds()).toEqual(['welcome', 'people', 'lost', 'welcome', 'people']);
    wish(who, pond, 1500);
    flush(1500, (message) => ({ ...(message as object), tick: -1 }));
    expect(kinds()).toEqual(['lost']);
  });

  it('notices another world, and gives up after the third time in a row', () => {
    const { follower, flush, kinds, keeper } = visit();
    flush(0);
    kinds();
    let now = 0;
    const live = (broken: boolean) => {
      // As if a browser had computed something else.
      if (broken) (follower.world as World).nextId++;
      keeper.beat((now += 1000));
      flush(now);
      for (let i = 0; i < 20; i++) follower.advance((now += 100));
      flush(now);
      return kinds();
    };
    const fetched = ['people', 'lost', 'welcome', 'people'];
    expect(live(false)).toEqual(['people']);
    expect(live(true)).toEqual(fetched);
    expect(live(false)).toEqual(['people']);
    for (let i = 0; i < 3; i++) expect(live(true)).toEqual(fetched);
    expect(live(true)).toEqual(['people', 'ended']);
    expect(live(false)).toEqual([]);
    expect(follower.wish(pond)).toBeNull();
  });

  it('starts anew after a long sleep instead of hurrying', () => {
    const { follower, flush, kinds, keeper } = visit();
    flush(0);
    for (let now = 0; now < 40_000; now += 8000) keeper.beat(now);
    flush(40_000);
    kinds();
    follower.advance(40_000);
    expect(kinds()).toEqual(['lost']);
    flush(40_000);
    expect(kinds()).toEqual(['welcome', 'people']);
  });

  it('stands still at the same place as a world that was stopped', () => {
    const { follower, flush, kinds, keeper } = visit();
    flush(0);
    const look = (from: number, to: number) => {
      for (let now = from; now <= to; now += 100) follower.advance(now);
      return follower.world?.tick;
    };
    look(0, 1000);
    keeper.pause(true, 1000);
    flush(1000);
    expect(look(1100, 9000)).toBe(10);
    keeper.beat(9000);
    flush(9000);
    expect(look(9100, 12_000)).toBe(10);
    keeper.pause(false, 12_000);
    flush(12_000);
    expect(look(12_100, 16_000)).toBe(45);
    keeper.beat(16_000);
    flush(16_000);
    look(16_100, 18_000);
    expect(kinds().filter((kind) => kind !== 'people')).toEqual(['welcome', 'paused', 'paused']);
  });

  it('ends when the keeper says so', () => {
    const { follower, flush, news } = visit();
    flush(0, () => ({ type: 'bye', reason: 'outdated' }));
    expect(news).toEqual([{ kind: 'ended', reason: 'outdated' }]);
    expect(follower.advance(1000)).toEqual([]);
  });
});

describe('someone who comes later', () => {
  it('also sees how something is undone that happened before', () => {
    const { keeper, enter, wish, hear } = makeKeeper(makeSetup({ seed: 5 }));
    const ada = enter('Ada');
    wish(ada, { kind: 'brush', brush: 'remove', size: 3, places: [at(20, 20), at(26, 20)] }, 900);
    const late = enter('Mert', 1000);
    const welcome = hear(late)[0];
    if (!isWelcome(welcome)) throw new Error('no welcome');
    const timeline = new Timeline(welcome.world);
    wish(ada, { kind: 'undo' }, 2000);
    keeper.beat(3000);
    for (const message of hear(late)) {
      if (message.type === 'deed') timeline.add({ ...message, kind: 'deed' });
      if (message.type === 'beat') timeline.add({ ...message, kind: 'check' });
    }
    while (timeline.world.tick < 30) timeline.step();
    expect([timeline.agreed, timeline.isApart]).toEqual([1, false]);
  });
});
