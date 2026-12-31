import { seasonAt, type Season, type Species } from '../sim/index.ts';
import type { Place, Surroundings } from '../view/surroundings.ts';
import { BED_NAMES, type BedName } from './beds.ts';
import type { Random } from './synth.ts';
import { VARIANTS, type VoiceName } from './voices.ts';

/** How loud something is, from 0 to 1, and from which side it comes, from -1 to 1. */
export interface Level {
  loud: number;
  side: number;
}

export interface Call extends Level {
  voice: VoiceName;
  variant: number;
  /** Seconds until it begins. */
  delay: number;
  /** A little higher or lower than usual. */
  rate: number;
}

export interface Mix {
  beds: Record<BedName, Level>;
  /** How bright the wind is, in Hz. */
  tone: number;
  calls: readonly Call[];
}

/** Seconds in which a species is not heard again: at least, and how much longer at most. */
export const REST = 6;
const REST_MORE = 9;
/** The same between two calls of anyone. */
const PAUSE = 1.2;
const PAUSE_MORE = 3.6;
/** Between two thunders, also when time goes fast. */
const THUNDER_PAUSE = 7;
/** Nothing is only heard with one ear. */
const MOST_SIDE = 0.7;

const WIND_LOUD = [0.045, 0.08, 0.15, 0.25] as const;
const WIND_TONE = [450, 800, 1400, 2200] as const;

interface Habit {
  /** How often it is heard by day and by night, compared to the others. */
  day: number;
  night: number;
  loud: number;
  /** How much of it is left from high above. */
  far: number;
  seasons?: Partial<Record<Season, number>>;
  /** How much it likes rain. */
  rain?: number;
}

const HABITS: Record<Species, Habit> = {
  rabbit: { day: 0.4, night: 0.3, loud: 0.14, far: 0 },
  squirrel: { day: 0.8, night: 0, loud: 0.19, far: 0.1 },
  deer: { day: 0.4, night: 0.2, loud: 0.23, far: 0.4 },
  boar: { day: 0.6, night: 0.4, loud: 0.35, far: 0.2 },
  fox: { day: 0.3, night: 0.8, loud: 0.24, far: 0.5 },
  wolf: { day: 0.08, night: 1, loud: 0.18, far: 1 },
  bear: { day: 0.4, night: 0.3, loud: 0.41, far: 0.3 },
  songbird: {
    ...{ day: 2, night: 0, loud: 0.18, far: 0.6, rain: 0.3 },
    seasons: { spring: 1.4, autumn: 0.6, winter: 0.3 },
  },
  hawk: { day: 0.4, night: 0, loud: 0.15, far: 1, rain: 0.3 },
  owl: { day: 0, night: 1.2, loud: 0.2, far: 0.9, rain: 0.5 },
  fish: { day: 0.5, night: 0.4, loud: 0.22, far: 0 },
  duck: { day: 0.8, night: 0.1, loud: 0.27, far: 0.4 },
  frog: { day: 0.4, night: 1.4, loud: 0.22, far: 0.3, rain: 1.5, seasons: { autumn: 0.4 } },
};

/** Animals are quiet while something terrible happens. */
const FRIGHT = 0.25;

const mixOf = (from: number, to: number, share: number) => from + (to - from) * share;
const limitSide = (side: number) => Math.min(MOST_SIDE, Math.max(-MOST_SIDE, side * MOST_SIDE));
/** What is left of a sound over a distance. */
const over = (distance: number) => 1 / (1 + distance * distance * 0.6);
/** Something that covers four times as much is twice as loud. */
const most = (share: number, enough: number) => Math.sqrt(Math.min(1, share / enough));

/** How loud everything is that is there all the time. */
export function mixBeds(around: Surroundings): Pick<Mix, 'beds' | 'tone'> {
  const { near, water, trees, meadow, fire, weather, wind, dark, disaster } = around;
  const level = (loud: number, side = 0): Level => ({
    loud: Math.min(1, loud),
    side: limitSide(side),
  });
  const kind = disaster?.kind;
  const season = seasonAt(around.tick);
  const tornado = kind === 'tornado' && disaster ? over(disaster.distance) : 0;

  const windy = Math.min(WIND_LOUD.length - 1, wind);
  let gusts = (WIND_LOUD[windy] ?? 0) * mixOf(0.75, 1.15, most(trees.share, 0.4));
  let tone = WIND_TONE[windy] ?? 0;
  if (kind === 'storm') gusts = Math.max(gusts, 0.2);
  if (kind === 'blizzard') [gusts, tone] = [0.4, 2400];
  gusts = Math.max(gusts, tornado * 0.4);

  const raining = weather === 'rain' ? (kind === 'storm' ? 0.22 : 0.16) : 0;
  const flooding = kind === 'flood' ? 0.16 : 0;
  const waves = most(water.share, 0.35) * 0.13 * mixOf(0.2, 1, near);

  const chirping = { spring: 0.5, summer: 1, autumn: 0.5, winter: 0 }[season];
  const calm = weather === 'clear' || weather === 'drought' ? 1 - windy * 0.2 : 0;
  const insects = 0.06 * chirping * calm * dark * most(meadow.share, 0.4) * mixOf(0.35, 1, near);

  const rumbles = { storm: 0.05, flood: 0.12, blizzard: 0.06, tornado: 0, quake: 0 };
  let rumble = kind ? rumbles[kind] : 0;
  if (kind === 'quake' && disaster) rumble = 0.6 * mixOf(0.4, 1, over(disaster.distance));
  rumble = Math.max(rumble, tornado * 0.4);

  return {
    tone,
    beds: {
      wind: level(gusts, tornado > 0 ? disaster?.side : 0),
      water: level(Math.max(waves, flooding), water.side),
      rain: level(raining * mixOf(0.7, 1, near)),
      fire: level(most(fire.share, 14) * 0.32 * mixOf(0.25, 1, near), fire.side),
      insects: level(insects, meadow.side),
      rumble: level(rumble, tornado > 0 || kind === 'quake' ? disaster?.side : 0),
    },
  };
}

const SILENCE: Pick<Mix, 'beds' | 'tone'> = {
  beds: Object.fromEntries(BED_NAMES.map((name) => [name, { loud: 0, side: 0 }])) as Mix['beds'],
  tone: 450,
};

/** Decides what is to be heard. Knows nothing about how a browser plays it. */
export class Mixer {
  /** The time when a species may be heard again. */
  private readonly rests = new Map<Species, number>();
  private next = 0;
  private thunder = { tick: -1, next: 0 };
  /** Whether it has already looked at a world. */
  private started = false;

  constructor(private readonly random: Random) {}

  /** `now` is in seconds. */
  mix(around: Surroundings | null, now: number): Mix {
    if (!around) {
      this.started = false;
      return { ...SILENCE, calls: [] };
    }
    if (!this.started) {
      this.started = true;
      this.next = now + PAUSE;
      this.thunder = { tick: around.lightning?.tick ?? -1, next: 0 };
    }
    const calls: Call[] = [];
    const thunder = this.roll(around, now);
    if (thunder) calls.push(thunder);
    const call = now >= this.next ? this.choose(around, now) : null;
    if (call) calls.push(call);
    return { ...mixBeds(around), calls };
  }

  private roll({ lightning }: Surroundings, now: number): Call | null {
    const { thunder, random } = this;
    // Another storm, or another world.
    if (!lightning || lightning.tick < thunder.tick) thunder.tick = -1;
    if (!lightning || lightning.tick === thunder.tick) return null;
    thunder.tick = lightning.tick;
    if (now < thunder.next) return null;
    thunder.next = now + THUNDER_PAUSE;
    // It is seen before it is heard.
    const delay = 0.5 + Math.min(2.5, lightning.distance) + random() * 0.5;
    return this.call('thunder', lightning, 0.9 * mixOf(0.4, 1, over(lightning.distance)), delay);
  }

  private choose(around: Surroundings, now: number): Call | null {
    const { random, rests } = this;
    const { animals, dark, near, weather, disaster } = around;
    const season = seasonAt(around.tick);
    const chances = [...animals].map(([species, place]) => {
      const { day, night, seasons, rain = 1, far } = HABITS[species];
      let chance = mixOf(day, night, dark) * (seasons?.[season] ?? 1) * mixOf(far, 1, near);
      if (weather === 'rain') chance *= rain;
      if (disaster) chance *= FRIGHT;
      return { species, place, chance: now < (rests.get(species) ?? 0) ? 0 : chance };
    });
    this.next = now + PAUSE + random() * PAUSE_MORE;
    const all = chances.reduce((sum, { chance }) => sum + chance, 0);
    // With only a few of them around, it is often quiet.
    let left = random() * Math.max(all, 1.5);
    const chosen = chances.find(({ chance }) => (left -= chance) < 0);
    if (!chosen) return null;
    const { species, place } = chosen;
    rests.set(species, now + REST + random() * REST_MORE);
    const { loud, far } = HABITS[species];
    return this.call(species, place, loud * over(place.distance) * mixOf(far, 1, near), 0);
  }

  private call(voice: VoiceName, { side }: Place, loud: number, delay: number): Call {
    const { random } = this;
    const variant = Math.trunc(random() * VARIANTS);
    return { voice, variant, loud, side: limitSide(side), delay, rate: 0.94 + random() * 0.12 };
  }
}
