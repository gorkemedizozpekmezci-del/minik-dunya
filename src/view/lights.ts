import { TICKS_PER_DAY } from '../sim/index.ts';
import { CELL } from './camera.ts';

/** Red, green and blue, each of them from 0 to 1. */
export type Tone = readonly [red: number, green: number, blue: number];

/** Something that shines, in pixels of the art. Its light gets weaker towards its edge. */
export interface Light {
  x: number;
  y: number;
  radius: number;
  tone: Tone;
  /** From 0 to 1. */
  strength: number;
}

const WHITE: Tone = [1, 1, 1];
/** Everyone can still be seen at night: blue stays almost as it is, and red goes most. */
const NIGHT: Tone = [0.44, 0.52, 0.75];
const GOLD: Tone = [1, 0.86, 0.6];
/** How much of the golden light comes through clouds. */
const THROUGH = 0.25;

const between = (from: Tone, to: Tone, share: number) =>
  from.map((part, index) => part + ((to[index] ?? 0) - part) * share) as [number, number, number];
const smooth = (share: number) => share * share * (3 - 2 * share);

/**
 * What is left of each color in the light of the sky. `dark` is 1 at night, `gold` is 1 when the sun is
 * low, and `clouds` is 1 when it cannot be seen.
 */
export function ambientOf(dark: number, gold: number, clouds: number): Tone {
  const night = between(WHITE, NIGHT, smooth(dark));
  const sun = between(WHITE, GOLD, gold * (1 - clouds * (1 - THROUGH)));
  return [night[0] * sun[0], night[1] * sun[1], night[2] * sun[2]];
}

/** When the golden light comes, is there in full, and has gone again, in ticks of a day. */
const GOLDEN_HOURS = [
  [620, 755, 850],
  [1085, 1160, TICKS_PER_DAY + 90],
] as const;

/** How golden the light is: twice a day, slowly up to 1 and back to 0. */
export function goldAt(tick: number): number {
  const now = tick % TICKS_PER_DAY;
  let gold = 0;
  for (const time of [now, now + TICKS_PER_DAY]) {
    for (const [start, peak, end] of GOLDEN_HOURS) {
      if (time <= start || time >= end) continue;
      gold = smooth(time < peak ? (time - start) / (peak - start) : (end - time) / (end - peak));
    }
  }
  return gold;
}

/** Seconds until the light of a fire has come or gone. It never flickers: only the flames move. */
const FADE = 1;
const FIRE: Omit<Light, 'x' | 'y' | 'strength'> = { radius: 52, tone: [1, 0.46, 0.14] };
const FIREFLY: Omit<Light, 'x' | 'y' | 'strength'> = { radius: 17, tone: [0.9, 0.86, 0.3] };

export const fireflyLight = (x: number, y: number, strength: number): Light => ({
  ...{ ...FIREFLY, x, y },
  strength: strength * 0.5,
});

/** Where the foot of a flame is, in pixels of the art. Not all in a line. */
export function flameAt(at: number, width: number): { x: number; y: number } {
  return {
    x: ((at % width) + 0.5) * CELL + ((at * 29) % 9) - 4,
    y: (Math.floor(at / width) + 0.9) * CELL + ((at * 17) % 7) - 4,
  };
}

/** Remembers how bright every fire is, so that none of them lights up at once. */
export class FireLights {
  /** From 0 to 1 for each cell that burns, or did so a moment ago. */
  private readonly levels = new Map<number, number>();
  private known = false;

  constructor(private readonly width: number) {}

  /** Moves on by some seconds, and says whether anything has changed. */
  fade(fires: ReadonlyMap<number, ReadonlySet<number>>, seconds: number): boolean {
    const { levels, width } = this;
    // What burns already when a world is opened is bright at once.
    const step = this.known ? seconds / FADE : 1;
    this.known = true;
    let changed = false;
    const change = (at: number, level: number) => {
      changed = true;
      if (level > 0) levels.set(at, Math.min(1, level));
      else levels.delete(at);
    };
    for (const row of fires.values()) {
      for (const at of row) {
        const level = levels.get(at) ?? 0;
        if (level < 1) change(at, level + step);
      }
    }
    for (const [at, level] of levels) {
      if (!fires.get(Math.floor(at / width))?.has(at)) change(at, level - step);
    }
    return changed;
  }

  /** All fires between two rows. Where many of them burn, each one adds less. */
  each(y0: number, y1: number, visit: (light: Light) => void): void {
    const { levels, width } = this;
    for (const [at, level] of levels) {
      const row = Math.floor(at / width);
      if (row < y0 || row >= y1) continue;
      let crowd = 0;
      for (const beside of [-width - 1, -width, 1 - width, -1, 1, width - 1, width, width + 1]) {
        crowd += levels.get(at + beside) ?? 0;
      }
      const { x, y } = flameAt(at, width);
      visit({ ...FIRE, x, y: y - 4, strength: (smooth(level) * 0.95) / (1 + crowd * 0.45) });
    }
  }
}
