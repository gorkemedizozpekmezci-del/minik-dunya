import type { Size } from './camera.ts';
import type { Bounds, PutGround } from './ground.ts';
import type { Light, Tone } from './lights.ts';
import type { Sun } from './motion.ts';
import type { Scenery, Strip } from './scenery.ts';
import type { Sprite } from './sprites.ts';

/** The ground of a map, which is brought up to date while the world goes on. */
export interface Land {
  map: Size;
  terrain: Uint8Array;
  /** The colors of the ground now, in the order of `INKS`. */
  inks: readonly string[];
  scenery: Scenery;
}

/** What an image shows. All of it is in pixels of the device, except the zoom. */
export interface View {
  width: number;
  height: number;
  /** Where the map begins. */
  left: number;
  top: number;
  /** Pixels of the device for each pixel of the art. */
  zoom: number;
  /** The cells on the screen, with some more below for what is taller than a cell. */
  bounds: Bounds;
  sun: Sun;
  /** What moves the trees: how strongly the wind blows to the right, and in any direction. */
  wind: { side: number; force: number };
  /** Seconds for what moves by itself, or `null` if nothing should. */
  beat: number | null;
}

/** A rectangle in pixels of the device. */
export type Box = readonly [x: number, y: number, width: number, height: number];

/** For the ring around an animal and the border of a brush: dark and light, to be seen on any ground. */
export const [DARK, LIGHT] = ['#24302a', '#fffaf0'];
export const RIPPLE = '#79bade';
/** Ripples go around in so many steps. */
export const RIPPLE_STEPS = 23;

/**
 * Puts an image onto a canvas, from back to front. There are two of them: one for the graphics card
 * and a plain one that works everywhere. What an image consists of is not their business.
 *
 * Places on the map are in pixels of the art.
 */
export interface Painter {
  readonly canvas: HTMLCanvasElement;
  /** Takes over a piece of the ground. */
  readonly putGround: PutGround;
  /** To be called after something has grown or fallen in a cell. */
  changeStrip(at: number, strip: Strip): void;

  /**
   * To be called after `inks` have changed. Says whether all of the ground has the new colors at once.
   * Otherwise it has to be put again.
   */
  changeInks(): boolean;

  start(view: View): void;
  /** `step` moves the ripples on the water. Also the shadows right below the scenery. */
  drawGround(step: number): void;
  /** Trees, rocks and bushes of a row. */
  drawStrip(strip: Strip): void;
  /** The shadow of something that stands on a point. Only where the graphics card can help. */
  castShadow(sprite: Sprite, x: number, y: number): void;
  /** A sprite that stands on a point. */
  stamp(sprite: Sprite, x: number, y: number, alpha?: number): void;
  fill(color: string, x: number, y: number, width: number, height: number): void;
  /** An ellipse around a point. `thickness` is in pixels of the device. */
  ring(
    color: string,
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    thickness: number,
  ): void;
  /**
   * Puts all that was drawn so far into the light of the sky, of which only the part `ambient` is left,
   * and lets some things shine.
   */
  light(ambient: Tone, lights: readonly Light[]): void;
  /** Boxes of one color on top of everything. */
  cover(color: string, alpha: number, boxes: readonly Box[]): void;
  finish(): void;

  dispose(): void;
}
