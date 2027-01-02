import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  TICKS_PER_SECOND,
  applyAction,
  fingerprint,
  forSpecies,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  createWorld,
  type World,
} from '../sim/index.ts';
import { anyActions, anySetup, findFaults } from '../sim/testing.ts';
import { readyWorld } from '../worlds/index.ts';
import { Follower, type News } from './follower.ts';
import { UNDO_TIME } from './limits.ts';
import { readFromKeeper, writeFromKeeper, type SharedAction } from './protocol.ts';
import { anyWish, makeKeeper } from './testing.ts';
import { Timeline, type Item } from './timeline.ts';

const RUNS = Number(import.meta.env.VITE_RUNS ?? 10);

/** One direction of a connection. Messages take longer or shorter, but stay in their order. */
class Line<T> {
  private readonly sent: { due: number; message: T }[] = [];
  send(message: T, due: number): void {
    this.sent.push({ due: Math.max(due, this.sent.at(-1)?.due ?? 0), message });
  }
  receive(now: number): T[] {
    const later = this.sent.findIndex(({ due }) => due > now);
    return this.sent.splice(0, later < 0 ? this.sent.length : later).map(({ message }) => message);
  }
}

const anyVisitor = fc.record({
  joins: fc.nat({ max: 8000 }),
  /** How long messages take, one after the other. Some connections are very bad. */
  pauses: fc.oneof(
    fc.array(fc.nat({ max: 100 }), { minLength: 1, maxLength: 8 }),
    fc.array(fc.nat({ max: 3000 }), { minLength: 1, maxLength: 8 }),
  ),
  wishes: fc.array(
    fc.record({
      at: fc.nat({ max: 15_000 }),
      wish: fc.oneof(
        { weight: 4, arbitrary: anyWish },
        { weight: 1, arbitrary: fc.constant({ kind: 'undo' as const }) },
      ),
    }),
    { minLength: 5, maxLength: 14 },
  ),
});

describe('an undo in a shared world', () => {
  it('comes too late after two minutes', () => {
    const { keeper, enter, wish, hear } = makeKeeper({ animals: forSpecies(() => 0) });
    const ada = enter('Ada');
    const minutes = (UNDO_TIME / TICKS_PER_SECOND) * 1000;
    const undoAfter = (from: number, pause: number) => {
      wish(ada, { kind: 'brush', brush: 'rock', size: 0, places: [1] }, from);
      for (let passed = 0; passed <= pause; passed += 10_000) keeper.advance(from + passed);
      hear(ada);
      wish(ada, { kind: 'undo' }, from + pause);
      return hear(ada)[0]?.type;
    };
    expect(undoAfter(0, minutes)).toBe('deed');
    expect(undoAfter(minutes, minutes + 100)).toBe('refused');
  });
});

describe('all visitors of a shared world', () => {
  it('always see the same one, whatever they do and however late they hear of it', async () => {
    let [returns, deeds, mends] = [0, 0, 0];
    await fc.assert(
      fc.property(
        anySetup,
        fc.array(anyVisitor, { minLength: 2, maxLength: 3 }),
        async (setup, plans) => {
          const { keeper, said } = makeKeeper(setup);
          const visitors = plans.map(({ joins, pauses, wishes }) => {
            const toKeeper = new Line<string>();
            const fromKeeper = new Line<ReturnType<typeof writeFromKeeper>>();
            const news: News[] = [];
            let time = 0;
            let count = 0;
            const late = () => time + (pauses[count++ % pauses.length] as number);
            const follower = new Follower(
              (data) => {
                toKeeper.send(data, late());
              },
              (one) => news.push(one),
            );
            return {
              who: 0,
              joins,
              news,
              follower,
              toKeeper,
              fromKeeper,
              late,
              wishes: wishes.sort((a, b) => a.at - b.at),
              setTime: (now: number) => (time = now),
            };
          });
          const deliver = () => {
            for (const { to, message } of said.splice(0)) {
              const visitor = visitors.find(({ who }) => who === to);
              visitor?.fromKeeper.send(writeFromKeeper(message), visitor.late());
            }
          };
          for (let now = 0; now <= 24_000; now += 50) {
            if (now % 2000 === 0) keeper.beat(now);
            for (const visitor of visitors) {
              visitor.setTime(now);
              const { follower, joins, wishes } = visitor;
              if (visitor.who === 0 && now >= joins) {
                visitor.who = keeper.join(String(joins), now) as number;
                follower.hello('Ada');
              }
              while (wishes[0] && wishes[0].at <= now) {
                follower.wish((wishes.shift() as (typeof wishes)[0]).wish);
              }
              for (const data of visitor.toKeeper.receive(now)) {
                keeper.receive(visitor.who, data, now);
              }
              deliver();
              for (const data of visitor.fromKeeper.receive(now)) {
                follower.receive(await readFromKeeper(await data), now);
              }
              follower.advance(now);
            }
          }
          // By now, everything has arrived. So the worlds only have to come to the same tick.
          const end = restoreWorld(keeper.save(0).world);
          const ahead = Math.max(...visitors.map(({ follower }) => follower.world?.tick ?? 0));
          while (end.tick < ahead) stepWorld(end);
          for (const { follower, news } of visitors) {
            expect(news.filter(({ kind }) => kind === 'lost' || kind === 'ended')).toEqual([]);
            const world = follower.world as World;
            while (world.tick < end.tick) stepWorld(world);
            expect(fingerprint(world)).toBe(fingerprint(end));
            expect(findFaults(world)).toEqual([]);
            returns += follower.returns;
            for (const one of news) {
              if (one.kind !== 'deed') continue;
              deeds++;
              if (one.deed.action.kind === 'mend') mends++;
            }
          }
        },
      ),
      { numRuns: RUNS },
    );
    // Otherwise, this would have shown nothing.
    if (RUNS > 10) console.info({ returns, deeds, mends });
    expect(returns).toBeGreaterThan(0);
    expect(deeds).toBeGreaterThan(RUNS);
    expect(mends).toBeGreaterThan(0);
  });

  it('see the same one, whatever happens in it and in whatever order they hear of it', async () => {
    let returns = 0;
    await fc.assert(
      fc.property(
        anySetup,
        anyActions,
        fc.array(fc.nat({ max: 45 }), { minLength: 1, maxLength: 6 }),
        (setup, actions, pauses) => {
          const snapshot = takeSnapshot(createWorld(setup));
          const world = restoreWorld(snapshot);
          const timeline = new Timeline(snapshot);
          const log = actions.sort((a, b) => a.tick - b.tick);
          const told: { due: number; item: Item }[] = [];
          const tell = (item: Item) => {
            const pause = pauses[told.length % pauses.length] as number;
            // A connection keeps the order, so one late message holds up all others.
            told.push({ due: Math.max(told.at(-1)?.due ?? 0, item.tick + pause), item });
          };
          for (let tick = 0; tick <= 110; tick++) {
            for (; log[0]?.tick === tick; log.shift()) {
              const { action } = log[0];
              if (action.kind === 'undo' || action.kind === 'settings') continue;
              applyAction(world, action);
              tell({ kind: 'deed', tick, action });
            }
            if (tick % 20 === 10) tell({ kind: 'check', tick, print: fingerprint(world) });
            for (; told[0] && told[0].due <= tick; told.shift()) timeline.add(told[0].item);
            timeline.settle();
            if (tick === 110) break;
            stepWorld(world);
            timeline.step();
          }
          expect(timeline.isApart).toBe(false);
          expect(fingerprint(timeline.world)).toBe(fingerprint(world));
          returns += timeline.returns;
        },
      ),
      { numRuns: RUNS * 4 },
    );
    expect(returns).toBeGreaterThan(RUNS);
  });

  it('see the same one on the large map, in which everything happens at once', () => {
    const snapshot = takeSnapshot(createWorld(readyWorld('wilds', 7)));
    const world = restoreWorld(snapshot);
    const timeline = new Timeline(snapshot);
    const deeds: { tick: number; action: SharedAction }[] = [];
    const place = (i: number) => (i * 7919) % (world.terrain.length - 6);
    for (let i = 1; i <= 400; i++) {
      if (i % 6 === 0) {
        const brush = (['water', 'tree', 'wolf', 'remove', 'fire', 'sand', 'rabbit'] as const)[
          (i / 6) % 7
        ] as 'water';
        const places = Array.from({ length: 6 }, (_, step) => place(i) + step);
        const action: SharedAction =
          i % 90 === 0
            ? { kind: 'disaster', disaster: 'tornado', at: place(i) }
            : { kind: 'brush', brush, size: 1, stroke: i, places };
        applyAction(world, action);
        deeds.push({ tick: world.tick, action });
      }
      stepWorld(world);
      timeline.step();
      // Nothing is heard for a while, and then all of it at once.
      while (i % 25 === 0 && deeds[0]) {
        timeline.add({ kind: 'deed', ...(deeds.shift() as (typeof deeds)[0]) });
      }
    }
    for (const deed of deeds) timeline.add({ kind: 'deed', ...deed });
    timeline.settle();
    expect(timeline.returns).toBeGreaterThan(10);
    expect(fingerprint(timeline.world)).toBe(fingerprint(world));
  });
});
