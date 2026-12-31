import type { DisasterView } from '../live/frame.ts';
import { CELL, type Size } from './camera.ts';
import type { Painter } from './painter.ts';
import type { Sprites } from './sprites.ts';

/** Seconds that the light of a bolt takes to come and go again. It is a glow, never a flash. */
const GLOW = 1.1;
const GLOW_STRENGTH = 0.6;
/** Those who prefer less motion see a weaker light, and no bolt. */
const CALM_GLOW = 0.3;

/** Seconds until a tornado has come up or is gone. */
const RISE = 1.5;
/** How quickly the picture of a tornado follows the real one, which goes from cell to cell. */
const FOLLOW = 1.8;
/** Pixels of the art between two slices of a tornado. */
const SLICE = 6;
const DEBRIS = 16;
const DEBRIS_COLORS = ['#6b4a2e', '#8b7a55', '#5d8a4a', '#c9b37e'] as const;

/** How far the map moves in a quake, in pixels of the page. */
const SHAKE = 2.2;

/** How bright a bolt is after some seconds: from 0 to 1 and back, slowly at both ends. */
export function glowAt(seconds: number): number {
  if (seconds < 0 || seconds >= GLOW) return 0;
  return Math.sin((seconds / GLOW) * Math.PI) ** 2;
}

/**
 * Draws what is special about disasters: lightning, tornados and quakes. Floods, cracks and snow are a
 * part of the ground, and blizzards are weather.
 */
export class Turmoil {
  /** The last bolt that is shown, and for how long already. */
  private bolt = { at: 0, tick: -1, age: Infinity };
  /** Where the tornado is on the picture, in cells, and how much there is of it, from 0 to 1. */
  private funnel = { x: 0, y: 0, size: 0 };
  private quake: DisasterView | null = null;

  constructor(
    private readonly map: Size,
    private readonly sprites: Sprites,
  ) {}

  private middleOf(at: number): { x: number; y: number } {
    return { x: (at % this.map.width) + 0.5, y: Math.floor(at / this.map.width) + 0.5 };
  }

  /** Moves on by some seconds, and says whether anything has changed. */
  fade(disaster: DisasterView | null, seconds: number, lively: boolean): boolean {
    const { bolt, funnel } = this;
    const before = `${bolt.age} ${funnel.x} ${funnel.y} ${funnel.size}`;
    bolt.age = Math.min(GLOW, bolt.age + seconds);
    if (disaster && disaster.struck > bolt.tick) {
      // One after the other, also when time goes fast.
      if (bolt.age >= GLOW) Object.assign(bolt, { at: disaster.mark, age: 0 });
      bolt.tick = disaster.struck;
    }
    // After a new world or another storm.
    if (!disaster || disaster.struck < 0) bolt.tick = -1;

    const isHere = disaster?.kind === 'tornado';
    if (isHere) {
      const goal = this.middleOf(disaster.at);
      const share = funnel.size === 0 || !lively ? 1 : 1 - Math.exp(-seconds * FOLLOW);
      funnel.x += (goal.x - funnel.x) * share;
      funnel.y += (goal.y - funnel.y) * share;
    }
    const step = lively ? seconds / RISE : 1;
    funnel.size = isHere ? Math.min(1, funnel.size + step) : Math.max(0, funnel.size - step);
    this.quake = disaster?.kind === 'quake' ? disaster : null;
    return before !== `${bolt.age} ${funnel.x} ${funnel.y} ${funnel.size}`;
  }

  /** From 0 to 1 and back again, while a quake lasts. */
  private force(time: number): number {
    if (!this.quake) return 0;
    const { since, until } = this.quake;
    const share = Math.min(1, Math.max(0, (time - since) / (until - since)));
    return Math.sin(share * Math.PI);
  }

  /** How far the whole map is moved to the side and down. Only for those who like motion. */
  shake(time: number, beat: number): readonly [number, number] {
    const force = this.force(time) * SHAKE;
    return [Math.sin(beat * 24) * force, Math.sin(beat * 31 + 1) * force * 0.6];
  }

  /** Dust and waves in the ground around a quake. */
  drawQuake(painter: Painter, time: number, beat: number, zoom: number, lively: boolean): void {
    if (!this.quake) return;
    const { x, y } = this.middleOf(this.quake.at);
    const force = this.force(time);
    const waves = lively ? [0, 1 / 3, 2 / 3].map((part) => (beat * 0.5 + part) % 1) : [0.5];
    for (const wave of waves) {
      const reach = 1 + wave * 9;
      const thickness = zoom * 1.6 * (lively ? (1 - wave) * force : 1);
      if (thickness < 0.5) continue;
      painter.ring('#e4d3ac', x * CELL, y * CELL, reach * CELL, reach * CELL * 0.62, thickness);
    }
    if (!lively) return;
    for (let puff = 0; puff < 10; puff++) {
      const rise = (beat * 0.7 + puff * 0.37) % 1;
      const angle = puff * 2.4;
      const far = 1 + ((puff * 7) % 6);
      const place = { x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far * 0.7 };
      const alpha = 0.55 * force * (1 - rise);
      painter.stamp(this.sprites.smoke, place.x * CELL, place.y * CELL - rise * 9, alpha);
    }
  }

  /** The funnel is a pile of slices that sway. Its foot is where the tornado really is. */
  drawTornado(painter: Painter, beat: number, lively: boolean): void {
    const { size } = this.funnel;
    if (size === 0) return;
    const { funnel, smoke } = this.sprites;
    const [x, y] = [this.funnel.x * CELL, (this.funnel.y + 0.4) * CELL];
    const turn = lively ? beat : 0;
    const back = (angle: number) => Math.sin(angle) < 0;
    const debris = (behind: boolean) => {
      if (!lively) return;
      for (let piece = 0; piece < DEBRIS; piece++) {
        const angle = turn * (4 + (piece % 4)) + piece * 1.9;
        if (back(angle) !== behind) continue;
        const high = 3 + ((piece * 11) % 40);
        const far = (9 + ((piece * 5) % 9) + high * 0.35) * size;
        const color = DEBRIS_COLORS[piece % DEBRIS_COLORS.length] ?? DEBRIS_COLORS[0];
        const [left, top] = [x + Math.cos(angle) * far, y - high + Math.sin(angle) * far * 0.3];
        painter.fill(color, left, top, piece % 3 === 0 ? 3 : 2, piece % 3 === 0 ? 1 : 2);
      }
    };
    for (const [index, side] of [-1, 1, 0].entries()) {
      const sway = lively ? Math.sin(turn * 5 + index * 2) * 2 : 0;
      painter.stamp(smoke, x + side * 9 + sway, y + 2 - (side === 0 ? 0 : 2), 0.6 * size);
    }
    debris(true);
    for (const [index, slice] of funnel.entries()) {
      const height = index / (funnel.length - 1);
      const sway = Math.sin(turn * 2.2 - index * 0.5) * (1 + height * 5) * (lively ? 1 : 0);
      painter.stamp(slice, x + sway, y - index * SLICE, 0.82 * size);
      if (!lively) continue;
      // A light streak on the front that runs around.
      const angle = turn * 7 - index * 0.9;
      if (back(angle)) continue;
      const half = slice.width / 2 - 2;
      const streak = Math.max(2, Math.round(slice.width / 7));
      const top = y - index * SLICE - slice.height / 2;
      painter.fill('#f1ece0', x + sway + Math.cos(angle) * half - streak / 2, top, streak, 1);
    }
    debris(false);
  }

  /** The light of a bolt, above the night and below the rain. */
  drawBolt(painter: Painter, lively: boolean): void {
    const strength = glowAt(this.bolt.age);
    if (strength === 0) return;
    const { x, y } = this.middleOf(this.bolt.at);
    const { light, bolt } = this.sprites;
    const alpha = strength * (lively ? GLOW_STRENGTH : CALM_GLOW);
    painter.stamp(light, x * CELL, y * CELL + light.height / 2, alpha);
    if (lively) painter.stamp(bolt, x * CELL, y * CELL + 2, strength * 0.9);
  }
}
