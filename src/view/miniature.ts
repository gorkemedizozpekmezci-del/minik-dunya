import {
  animalCount,
  emptyView,
  frameDisaster,
  frameTick,
  readAnimal,
  readLook,
} from '../live/frame.ts';
import { Terrain, type Species } from '../sim/index.ts';
import type { Size } from './camera.ts';
import { ICE, SNOW, TERRAIN_COLORS, inkOf } from './ground.ts';
import { DARK, LIGHT, type Land } from './painter.ts';
import { toBytes } from './palette.ts';

const FIRE = '#e8622c';
const CRACK = '#5b4735';
/** So many ticks a bolt of lightning stays on the map. */
const BOLT_TICKS = 15;
/** What stands on snow is still seen through it. */
const SNOWY: Readonly<Record<number, string>> = {
  [Terrain.rock]: '#cfd3d2',
  [Terrain.tree]: '#8fae9c',
  [Terrain.bush]: '#a9c4ae',
  [Terrain.burnt]: '#b3b1ab',
  [Terrain.fallen]: '#c3b9a8',
};
/** Light and dark, so that hunters stand out for everyone. */
const DOTS: Record<Species, string> = {
  rabbit: LIGHT,
  squirrel: LIGHT,
  deer: LIGHT,
  boar: LIGHT,
  fox: '#7c1f12',
  wolf: '#7c1f12',
  bear: '#7c1f12',
  songbird: LIGHT,
  hawk: '#7c1f12',
  owl: '#7c1f12',
  fish: LIGHT,
  duck: LIGHT,
  frog: LIGHT,
};

/** The color of a cell from high above. */
export function colorOf(look: number, snowy: boolean, inks: readonly string[]): string {
  const { kind, level, burning, flooded, cracks } = readLook(look);
  if (burning) return FIRE;
  if (flooded) return inks[inkOf('flood')] ?? '';
  if (cracks > 1) return CRACK;
  if (kind === Terrain.water && level > 0) return inks[ICE] ?? '';
  if (snowy) return SNOWY[kind] ?? inks[SNOW] ?? '';
  return (kind === Terrain.meadow ? inks[level] : TERRAIN_COLORS[kind]) ?? '';
}

/** The whole map with all of its animals, as small as it has to be. */
export class Miniature {
  /** One pixel for each cell. */
  private cells: { context: CanvasRenderingContext2D; image: ImageData } | null = null;
  private readonly looks: Uint16Array;
  private stale = true;
  private readonly probe = emptyView();

  constructor(
    private readonly map: Size,
    private readonly land: Land,
    looks: Uint16Array,
  ) {
    this.looks = looks.slice();
  }

  update(at: number, look: number): void {
    this.looks[at] = look;
    this.stale = true;
  }

  /** To be called when seasons or snow have changed the colors. */
  recolor(): void {
    this.stale = true;
  }

  /** `frame` is where the animals are, and `selected` the id of the one that is followed. */
  draw(
    context: CanvasRenderingContext2D,
    frame: Int32Array | undefined,
    selected: number,
    ratio: number,
  ): void {
    const { map } = this;
    const { canvas } = context;
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (width === 0) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const cells = this.paintCells();
    if (!cells) return;
    const zoom = width / map.width;
    context.imageSmoothingEnabled = zoom < 1;
    context.drawImage(cells, 0, 0, width, height);

    const side = Math.max(2, Math.round(2 * ratio));
    for (let index = 0; frame && index < animalCount(frame); index++) {
      const { id, at, species } = readAnimal(frame, index, this.probe);
      const x = Math.round(((at % map.width) + 0.5) * zoom - side / 2);
      const y = Math.round((Math.floor(at / map.width) + 0.5) * zoom - side / 2);
      if (id === selected) {
        context.fillStyle = DARK;
        context.fillRect(x - 2 * side, y - 2 * side, side * 5, side * 5);
        context.fillStyle = LIGHT;
        context.fillRect(x - side, y - side, side * 3, side * 3);
      }
      context.fillStyle = DOTS[species];
      context.fillRect(x, y, side, side);
    }
    if (frame) this.markDisaster(context, frame, zoom, side);
  }

  /** Shows where a tornado, a quake or the last lightning is. */
  private markDisaster(
    context: CanvasRenderingContext2D,
    frame: Int32Array,
    zoom: number,
    side: number,
  ): void {
    const disaster = frameDisaster(frame);
    if (!disaster) return;
    const { kind, struck } = disaster;
    const bolt = struck >= 0 && frameTick(frame) - struck <= BOLT_TICKS;
    if (kind !== 'tornado' && kind !== 'quake' && !bolt) return;
    const at = bolt ? disaster.mark : disaster.at;
    const x = ((at % this.map.width) + 0.5) * zoom;
    const y = (Math.floor(at / this.map.width) + 0.5) * zoom;
    for (const [color, thickness] of [
      [DARK, side * 2],
      [bolt ? '#ffe27a' : LIGHT, side],
    ] as const) {
      context.strokeStyle = color;
      context.lineWidth = thickness;
      context.beginPath();
      context.arc(x, y, side * (bolt ? 2 : 4), 0, Math.PI * 2);
      context.stroke();
    }
  }

  private paintCells(): HTMLCanvasElement | null {
    if (!this.cells) {
      const canvas = document.createElement('canvas');
      canvas.width = this.map.width;
      canvas.height = this.map.height;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) return null;
      this.cells = { context, image: context.createImageData(canvas.width, canvas.height) };
      this.stale = true;
    }
    const { context, image } = this.cells;
    if (!this.stale) return context.canvas;
    this.stale = false;
    const { scenery, inks } = this.land;
    /** Each color is only worked out once. */
    const known = new Map<number, readonly number[]>();
    this.looks.forEach((look, at) => {
      const snowy = scenery.isSnowy(at);
      const key = look * 2 + (snowy ? 1 : 0);
      let color = known.get(key);
      if (!color) known.set(key, (color = [...toBytes(colorOf(look, snowy, inks)), 255]));
      image.data.set(color, at * 4);
    });
    context.putImageData(image, 0, 0);
    return context.canvas;
  }
}
