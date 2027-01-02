import type { World } from '../sim/index.ts';
import { DISASTER_PAUSE, OWN_DISASTER_PAUSE, WEATHER_PAUSE } from '../together/limits.ts';
import type { Deed, Refusal, Waits, Wish } from '../together/protocol.ts';
import { calmWait, judgeBrush } from '../together/rules.ts';
import { TICKS_PER_SECOND } from '../sim/index.ts';

/** In so many seconds, each of these can be done again. 0 means now. */
export interface Patience {
  weather: number;
  disaster: number;
  /** To end the disaster of now. */
  calm: number;
}
export const NO_WAIT: Patience = { weather: 0, disaster: 0, calm: 0 };

/** Fires and droughts count as disasters, too. */
export const isDisaster = (wish: Wish | Deed['action']): boolean =>
  wish.kind === 'disaster' ||
  (wish.kind === 'weather' && wish.weather === 'drought') ||
  (wish.kind === 'brush' && wish.brush === 'fire');

/**
 * Knows how long to wait, by the same rules as the keeper, so that nobody has to try it out. The keeper
 * still has the last word.
 */
export class Waiting {
  private nextWeather = 0;
  private nextDisaster = 0;
  /** When this visitor can call a disaster, in milliseconds. */
  private ownDisaster = 0;

  begin({ weather, disaster, own }: Waits, now: number): void {
    this.nextWeather = weather;
    this.nextDisaster = disaster;
    this.ownDisaster = now + own;
  }

  hear({ action, tick }: Deed, isOwn: boolean, now: number): void {
    if (action.kind === 'weather') this.nextWeather = tick + WEATHER_PAUSE;
    if (!isDisaster(action)) return;
    this.nextDisaster = tick + DISASTER_PAUSE;
    if (isOwn) this.ownDisaster = now + OWN_DISASTER_PAUSE;
  }

  /** The keeper knows more: someone else from the same address may have called one. */
  hearRefusal(seconds: number, now: number): void {
    this.ownDisaster = Math.max(this.ownDisaster, now + seconds * 1000);
  }

  look(world: World, now: number): Patience {
    const { tick, disaster } = world;
    const calm = calmWait(world);
    const seconds = (ticks: number) => Math.max(0, Math.ceil(ticks / TICKS_PER_SECOND));
    return {
      // Another weather also ends a blizzard.
      weather: seconds(Math.max(this.nextWeather - tick, disaster?.kind === 'blizzard' ? calm : 0)),
      disaster: Math.max(
        seconds(Math.max(this.nextDisaster - tick, disaster ? disaster.until - tick : 0)),
        Math.ceil((this.ownDisaster - now) / 1000),
      ),
      calm: seconds(calm),
    };
  }

  /** Why the keeper would surely refuse it, or `null` if it has to be asked. */
  judge(wish: Wish, world: World, now: number): { reason: Refusal; wait: number } | null {
    const { weather, disaster, calm } = this.look(world, now);
    const wait = Math.max(
      wish.kind === 'weather' ? weather : 0,
      wish.kind === 'calm' ? calm : 0,
      isDisaster(wish) ? disaster : 0,
    );
    if (wait > 0) return { reason: 'soon', wait };
    const reason = wish.kind === 'brush' ? judgeBrush(world, wish) : null;
    return reason && { reason, wait: 0 };
  }
}
