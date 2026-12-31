import type { Wind } from '../live/frame.ts';
import type { DisasterKind, Weather } from '../sim/index.ts';
import type { Box, Painter } from './painter.ts';

/** Seconds until a weather has come or gone. */
const FADE = 1.2;
const DROP_SPEED = 620;
const FLAKE_SPEED = 55;
/** Pixels in a second that a flake is carried along by each strength of the wind. */
const FLAKE_DRIFT = 28;
const GUST_SPEED = 330;
/** How far a drop of rain is moved to the side while it falls, for each strength of the wind. */
const SLANT = 0.16;
/** How dark the night is. Everyone can still be seen. */
const DARKNESS = 0.5;

const FALLING = ['rain', 'snow', 'drought'] as const;

export interface SkyState {
  weather: Weather;
  wind: Wind;
  /** From 0 for the day to 1 for the night. */
  dark: number;
  disaster?: DisasterKind | undefined;
}

/**
 * Draws the weather and the night over the map. Nothing here flashes: the light changes slowly, and
 * rain and snow fall evenly.
 */
export class Sky {
  /** How much there is of each weather, from 0 to 1. */
  private readonly amounts = { rain: 0, snow: 0, drought: 0 };
  /** How much there is of a storm and of a blizzard, on top of their rain and snow. */
  private readonly worse = { storm: 0, blizzard: 0 };
  /** How dark it is, from 0 to 1. */
  dark = 0;
  /** The part of the wind that blows to the right, in strengths. It changes slowly. */
  side = 0;
  /** How strong it is in any direction. */
  force = 0;
  /** How far the wind has carried the flakes. */
  private carried = 0;

  /** Moves on by some seconds, and says whether anything has changed. */
  fade({ weather, wind, dark, disaster }: SkyState, seconds: number): boolean {
    const step = seconds / FADE;
    const towards = (value: number, goal: number) =>
      goal > value ? Math.min(goal, value + step) : Math.max(goal, value - step);
    let changed = false;
    for (const kind of FALLING) {
      const next = towards(this.amounts[kind], weather === kind ? 1 : 0);
      if (next !== this.amounts[kind]) changed = true;
      this.amounts[kind] = next;
    }
    for (const kind of ['storm', 'blizzard'] as const) {
      const next = towards(this.worse[kind], disaster === kind ? 1 : 0);
      if (next !== this.worse[kind]) changed = true;
      this.worse[kind] = next;
    }
    const next = towards(this.dark, dark);
    if (next !== this.dark) changed = true;
    this.dark = next;
    this.side = towards(this.side, Math.cos((wind.direction * Math.PI) / 4) * wind.strength);
    this.force = towards(this.force, wind.strength);
    if (Number.isFinite(seconds)) this.carried += this.side * FLAKE_DRIFT * seconds;
    return changed;
  }

  /** From 1 for sunshine to 0 for the night and for a sky full of clouds. */
  get clear(): number {
    return (1 - this.dark) * (1 - this.clouds);
  }

  get clouds(): number {
    return Math.max(this.amounts.rain, this.amounts.snow, this.worse.storm);
  }

  /** The colors of the time of the day. */
  drawNight(painter: Painter, width: number, height: number): void {
    const { dark } = this;
    if (dark === 0) return;
    const all: Box = [0, 0, width, height];
    // Warm in the evening and in the morning.
    const glow = dark * (1 - dark) * 0.5;
    if (glow > 0.005) painter.cover('#d9773a', glow, [all]);
    painter.cover('#0c1a40', DARKNESS * dark, [all]);
  }

  /** `beat` is the time in seconds, which stands still in a pause. */
  draw(painter: Painter, width: number, height: number, ratio: number, beat: number): void {
    const { rain, snow, drought } = this.amounts;
    const all: Box = [0, 0, width, height];
    const { storm, blizzard } = this.worse;
    if (storm > 0) painter.cover('#1b2536', 0.16 * storm, [all]);
    if (drought > 0) painter.cover('#e2a03e', 0.2 * drought, [all]);
    if (rain > 0) {
      painter.cover('#264268', 0.22 * rain, [all]);
      painter.cover('#d6e8f6', 0.5 * rain, rainDrops(width, height, ratio, beat, this.side));
    }
    if (snow > 0) {
      painter.cover('#5f7592', 0.16 * snow, [all]);
      const carried = beat === 0 ? 0 : this.carried;
      painter.cover('#ffffff', 0.85 * snow, snowFlakes(width, height, ratio, beat, carried));
    }
    if (blizzard > 0) {
      painter.cover('#e6eef5', 0.2 * blizzard, [all]);
      // Without motion, the veil has to be enough.
      if (beat > 0) {
        // Light ones for the water, and darker ones that are seen above snow.
        const boxes = gusts(width, height, ratio, beat, this.side);
        const half = boxes.length >> 1;
        painter.cover('#ffffff', 0.7 * blizzard, boxes.slice(half));
        painter.cover('#a9bccd', 0.55 * blizzard, boxes.slice(0, half));
      }
    }
  }
}

function rainDrops(
  width: number,
  height: number,
  ratio: number,
  beat: number,
  side: number,
): Box[] {
  const boxes: Box[] = [];
  const drops = Math.min(260, Math.round((width * height) / (ratio * ratio * 4200)));
  const [tall, wide] = [height / ratio + 40, width / ratio + 40];
  const slant = side * SLANT;
  for (let drop = 0; drop < drops; drop++) {
    const near = 0.75 + ((drop * 37) % 50) / 100;
    const y = (((drop * 7919) % 9973) / 9973) * tall + beat * DROP_SPEED * near;
    const round = Math.floor(y / tall);
    const fallen = y % tall;
    const x = ((((drop + round * 31) * 6151) % 9967) / 9967) * wide + (fallen - tall / 2) * slant;
    const [left, top] = [(((x % wide) + wide) % wide) - 20, fallen - 20];
    // A slanted line of three pixels.
    for (let part = 0; part < 3; part++) {
      boxes.push([
        Math.round((left + part * 5 * near * slant) * ratio),
        Math.round((top + part * 5 * near) * ratio),
        Math.ceil(1.5 * ratio),
        Math.ceil(5 * near * ratio),
      ]);
    }
  }
  return boxes;
}

function snowFlakes(
  width: number,
  height: number,
  ratio: number,
  beat: number,
  carried: number,
): Box[] {
  const boxes: Box[] = [];
  const flakes = Math.min(420, Math.round((width * height) / (ratio * ratio * 2600)));
  const [tall, wide] = [height / ratio + 20, width / ratio + 20];
  for (let flake = 0; flake < flakes; flake++) {
    const near = 0.6 + ((flake * 37) % 60) / 100;
    const y = (((flake * 7919) % 9973) / 9973) * tall + beat * FLAKE_SPEED * near;
    const sway = Math.sin(beat * near + flake) * 6;
    const x = (((flake * 6151) % 9967) / 9967) * wide + carried * near + sway;
    const size = Math.ceil((near > 0.95 ? 3 : 2) * ratio);
    boxes.push([
      Math.round(((((x % wide) + wide) % wide) - 10) * ratio),
      Math.round(((y % tall) - 10) * ratio),
      size,
      size,
    ]);
  }
  return boxes;
}

/** Snow that the wind of a blizzard carries along, almost level. */
function gusts(width: number, height: number, ratio: number, beat: number, side: number): Box[] {
  const boxes: Box[] = [];
  const count = Math.min(200, Math.round((width * height) / (ratio * ratio * 5200)));
  const [tall, wide] = [height / ratio + 20, width / ratio + 60];
  const way = side < 0 ? -1 : 1;
  for (let gust = 0; gust < count; gust++) {
    const near = 0.6 + ((gust * 37) % 60) / 100;
    const x = (((gust * 6151) % 9967) / 9967) * wide + beat * GUST_SPEED * near * way;
    const fall = beat * GUST_SPEED * 0.22 * near + Math.sin(beat * 1.3 + gust) * 8;
    const y = (((gust * 7919) % 9973) / 9973) * tall + fall;
    boxes.push([
      Math.round(((((x % wide) + wide) % wide) - 30) * ratio),
      Math.round((((y % tall) + tall) % tall) * ratio) - Math.round(10 * ratio),
      Math.ceil((near > 0.9 ? 16 : 9) * ratio),
      Math.ceil((near > 0.9 ? 2 : 1) * ratio),
    ]);
  }
  return boxes;
}
