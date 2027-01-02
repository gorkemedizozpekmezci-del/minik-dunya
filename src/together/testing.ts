import * as fc from 'fast-check';
import { TRAITS, createWorld, takeSnapshot, type WorldSetup } from '../sim/index.ts';
import { anyActions, makeSetup } from '../sim/testing.ts';
import { Keeper } from './keeper.ts';
import { newKept } from './kept.ts';
import {
  MAX_PLACES,
  writeToKeeper,
  type FromKeeper,
  type ToKeeper,
  type Welcome,
  type Wish,
} from './protocol.ts';

/** A keeper, and all that it has said. */
export function makeKeeper(overrides: Partial<WorldSetup> = {}) {
  const said: { to: number; message: FromKeeper }[] = [];
  const world = takeSnapshot(createWorld(makeSetup(overrides)));
  const keeper = new Keeper(newKept(world), (to, message) => {
    said.push({ to, message });
  });
  const say = (who: number, message: ToKeeper, now: number) => {
    keeper.receive(who, writeToKeeper(message), now);
  };
  const counts = new Map<number, number>();
  /** Those who cannot come in have no number, so they get one below 0. */
  let outside = 0;
  return {
    keeper,
    said,
    say,
    /** Each of them comes from somewhere else, if nothing is said about it. */
    enter: (name: string, now = 0, from = `${said.length} ${name}`): number => {
      const who = keeper.join(from, now);
      if (typeof who === 'string') {
        said.push({ to: --outside, message: { type: 'bye', reason: who } });
        return outside;
      }
      say(who, { type: 'hello', protocol: 1, engine: 2, name }, now);
      return who;
    },
    wish: (who: number, wish: Wish, now = 0) => {
      const n = (counts.get(who) ?? 0) + 1;
      counts.set(who, n);
      say(who, { type: 'act', n, wish }, now);
    },
    /** What it has said to someone since the last time. */
    hear: (who: number): FromKeeper[] => {
      const heard = said.filter(({ to }) => to === who).map(({ message }) => message);
      for (let i = said.length - 1; i >= 0; i--) if (said[i]?.to === who) said.splice(i, 1);
      return heard;
    },
  };
}

export const isWelcome = (message: FromKeeper | undefined): message is Welcome =>
  message?.type === 'welcome';

/** Anything that someone could wish for in a small world. */
export const anyWish: fc.Arbitrary<Wish> = anyActions
  .map((log) =>
    log.flatMap(({ action }): Wish[] => {
      if (action.kind === 'brush') {
        const isSpecies = action.brush in TRAITS;
        const most = isSpecies ? 3 : action.size === 3 ? 8 : action.size === 1 ? 30 : MAX_PLACES;
        const places = action.places.slice(0, most);
        if (places.length === 0) return [{ kind: 'undo' }];
        return [{ kind: 'brush', brush: action.brush, size: action.size, places }];
      }
      return action.kind === 'settings' || action.kind === 'mend' ? [{ kind: 'undo' }] : [action];
    }),
  )
  .filter((wishes) => wishes.length > 0)
  .map((wishes) => wishes[0] as Wish);
