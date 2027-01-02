import {
  animalCount,
  emptyView,
  findAnimal,
  frameDisaster,
  frameSnow,
  frameTick,
  frameWeather,
  frameWind,
  readAnimal,
  readChanges,
  readLook,
  type AnimalView,
} from '../live/frame.ts';
import {
  TRAITS,
  Terrain,
  isReed,
  brushCells,
  daylightAt,
  seasonAt,
  type Brush,
  type BrushSize,
} from '../sim/index.ts';
import type { Sketch } from '../live/protocol.ts';
import { outline } from './brush.ts';
import { Wardrobe, isSnowy } from './dress.ts';
import { CELL, limitCamera, toMap, type Camera, type Size } from './camera.ts';
import { Easel } from './easel.ts';
import { CROWN, Wings, canFly, eachMember } from './flight.ts';
import { Gaits } from './gait.ts';
import { Ground, type Bounds } from './ground.ts';
import { Miniature } from './miniature.ts';
import { drawButterflies, drawFalling, eachFirefly, type Fill } from './details.ts';
import { FireLights, fireflyLight, flameAt, goldAt, type Light } from './lights.ts';
import { lookAt, newMotion, placeAnimal, sunAt, type Motion } from './motion.ts';
import { DARK, LIGHT, RIPPLE_STEPS, type Box, type Land } from './painter.ts';
import { inkStep, inksAt } from './palette.ts';
import { Scenery } from './scenery.ts';
import { getSprites, type Sprite, type Sprites } from './sprites.ts';
import { lookAround, type Surroundings } from './surroundings.ts';
import { Tracks } from './tracks.ts';
import { Turmoil } from './turmoil.ts';
import { Sky } from './weather.ts';

interface Visible {
  animal: AnimalView;
  motion: Motion;
  /** How high above the ground a bird is. */
  height: number;
  flying: boolean;
  /** Whether it is in open water or below the ice. */
  wet: boolean;
}

/** How much of those under water can be seen: in the open, between reeds and below ice. */
const CLEARNESS = { open: 0.7, reeds: 0.45, ice: 0.3 } as const;
/** So many of the lowest rows of a picture are under water: of legs, and of all but the eyes. */
const [LEGS, HIDDEN] = [2, 3];
/** The shadow of a bird moves away from it while it climbs, by so much of its height. */
const SHADOW_SHIFT = 0.45;

/**
 * How far from its feet something of an animal can be seen, in pixels of the art: a hawk in the air, or
 * a deer with a sign above its antlers.
 */
const MARGIN = 52;
/** Ticks between two looks at the snow and the leaves. */
const DRESS_PAUSE = 10;
/** The colors of a line around cells, and how many points wide they are. */
type Strokes = readonly (readonly [color: string, points: number])[];
const MARK: Strokes = [
  [DARK, 5],
  [LIGHT, 2],
];
/** Whatever is as small as a pixel of the art is left out from further away, in pixels of the device. */
const DETAIL_ZOOM = 1;
/** Fresh and old footprints. */
const PRINTS = { snow: ['#8ea6b9', '#bccbd7'], sand: ['#bfa871', '#d3bf8c'] } as const;

const NO_SHAKE = [0, 0] as const;

/** What a stroke is going to be. All others are animals, which are only shown by where they go. */
const SKETCH_COLORS: Partial<Record<Brush, string>> = {
  meadow: '#8fc45a',
  water: '#3f8fd0',
  sand: '#ecce8e',
  rock: '#a3a39b',
  tree: '#2f6b3a',
  bush: '#8a4a7c',
  fire: '#e8622a',
};

/** Knows what a world looks like, and has it painted. Knows nothing about controls. */
export class Renderer {
  camera: Camera;
  /** The animal that has a ring around it, or 0. */
  selected = 0;
  /** Where a brush is, or a place that is shown. */
  readonly marks = new Map<'brush' | 'place', { at: number; size: BrushSize }>();
  /** Strokes that nobody has agreed to yet. */
  sketches: readonly Sketch[] = [];
  /** Without it, water, fire and rain are still and animals do not bob. */
  lively = true;
  /** Whether nights are left out. */
  alwaysDay = false;
  /** Leaves out all that is not a part of the world: the ring, the brush and marks. */
  bare = false;

  private readonly sprites: Sprites = getSprites();
  private readonly land: Land;
  private readonly wardrobe: Wardrobe;
  private inkStep = 0;
  private dressed = -1;
  private readonly ground: Ground;
  private readonly scenery: Scenery;
  private readonly sky = new Sky();
  private readonly turmoil: Turmoil;
  private readonly tracks: Tracks;
  private readonly easel: Easel;
  private readonly miniature: Miniature;
  private readonly terrain: Uint8Array;
  private readonly levels: Uint8Array;
  private readonly flooded = new Set<number>();
  /** The burning cells of each row. */
  private readonly fires = new Map<number, Set<number>>();
  private frame: Int32Array<ArrayBuffer> | undefined;
  /** These are used again for every image. */
  private readonly pool: Visible[] = [];
  private readonly visible: Visible[] = [];
  private readonly probe = newVisible();
  private readonly wings = new Wings();
  private readonly gaits = new Gaits();
  private readonly fireLights: FireLights;
  private readonly lights: Light[] = [];
  /** Whether the pixels of the art are smaller than those of the screen. */
  private far = false;
  private readonly signs: { x: number; y: number; kind: keyof typeof SIGNS }[] = [];

  /** `onPainter` is called when the way of drawing has changed. */
  constructor(
    private readonly host: HTMLElement,
    readonly map: Size,
    looks: Uint16Array,
    simple: boolean,
    onPainter: () => void,
  ) {
    this.terrain = Uint8Array.from(looks, (look) => readLook(look).kind);
    this.levels = Uint8Array.from(looks, (look) => readLook(look).level);
    looks.forEach((look, at) => {
      if (readLook(look).burning) this.addFire(at);
    });
    this.wardrobe = new Wardrobe(map);
    this.tracks = new Tracks(map.width);
    this.fireLights = new FireLights(map.width);
    const { dresses } = this.wardrobe;
    this.ground = new Ground(map, this.terrain, this.levels, dresses);
    looks.forEach((look, at) => {
      this.dressGround(at, look);
    });
    this.turmoil = new Turmoil(map, this.sprites);
    this.scenery = new Scenery(map, this.terrain, this.levels, dresses);
    const { terrain, scenery } = this;
    this.land = { map, terrain, scenery, inks: inksAt(0) };
    this.miniature = new Miniature(map, this.land, looks);
    this.camera = { x: (map.width * CELL) / 2, y: (map.height * CELL) / 2, zoom: 1 };
    this.easel = new Easel(host, this.land, simple, () => {
      this.ground.forget();
      onPainter();
    });
  }

  /** Whether the graphics card can be used now. */
  get capable(): boolean {
    return this.easel.capable;
  }

  setSimple(simple: boolean): void {
    this.easel.setSimple(simple);
  }

  dispose(): void {
    this.easel.dispose();
  }

  /** The size of the map on the page. */
  get screen(): Size {
    return { width: this.host.clientWidth, height: this.host.clientHeight };
  }

  /** Takes over a new frame, and gives back the one before. */
  setFrame(frame: Int32Array<ArrayBuffer>): Int32Array<ArrayBuffer> | undefined {
    const before = this.frame;
    this.frame = frame;
    readChanges(frame, (at, look) => {
      this.changeCell(at, look);
    });
    const tick = frameTick(frame);
    if (!before || tick % DRESS_PAUSE === 0 || Math.abs(tick - this.dressed) > DRESS_PAUSE) {
      this.changeSeason(tick, frameSnow(frame));
    }
    this.follow(frame, tick);
    return before;
  }

  /** Remembers who walks through snow and sand. */
  private follow(frame: Int32Array, tick: number): void {
    const { tracks, probe } = this;
    if (!tracks.startTick(tick)) return;
    for (let index = 0; index < animalCount(frame); index++) {
      tracks.add(readAnimal(frame, index, probe.animal), tick, this.isSoft);
    }
    tracks.endTick(tick);
  }

  private readonly isSoft = (at: number): boolean =>
    this.terrain[at] === Terrain.sand || this.scenery.isSnowy(at);

  /** Brings the colors of the ground, the snow and the leaves up to date. */
  private changeSeason(tick: number, snow: number): void {
    this.dressed = tick;
    let changed = false;
    this.wardrobe.update(this.terrain, tick, snow, (at, before) => {
      changed = true;
      if (isSnowy(before) !== this.scenery.isSnowy(at)) this.ground.dress(at);
      this.scenery.dress(at, (strip) => {
        this.easel.painter.changeStrip(at, strip);
      });
    });
    const step = inkStep(tick);
    if (step !== this.inkStep) {
      this.inkStep = step;
      this.land.inks = inksAt(tick);
      if (!this.easel.painter.changeInks()) this.ground.recolor();
      changed = true;
    }
    if (changed) this.miniature.recolor();
  }

  private changeCell(at: number, look: number): void {
    const { kind, level, burning } = readLook(look);
    const before = this.terrain[at] ?? 0;
    this.terrain[at] = kind;
    this.levels[at] = level;
    this.ground.update(at, kind !== before);
    this.dressGround(at, look);
    this.scenery.update(at, before, (strip) => {
      this.easel.painter.changeStrip(at, strip);
    });
    this.miniature.update(at, look);

    const fires = this.fires.get(Math.floor(at / this.map.width));
    if (burning) this.addFire(at);
    else if (fires?.delete(at) && level === 0 && (kind === before || kind === Terrain.burnt)) {
      this.ground.char(at);
    }
  }

  /** What lies on the ground of a cell for some time. */
  private dressGround(at: number, look: number): void {
    const { flowers, flooded, cracks } = readLook(look);
    this.ground.bloom(at, flowers);
    this.ground.flood(at, flooded);
    this.ground.crack(at, cracks);
    if (flooded) this.flooded.add(at);
    else this.flooded.delete(at);
  }

  private addFire(at: number): void {
    const row = Math.floor(at / this.map.width);
    this.fires.set(row, (this.fires.get(row) ?? new Set()).add(at));
  }

  /** The ground of a cell. */
  kindAt(at: number): number {
    return this.terrain[at] ?? 0;
  }

  /** Whether there is ice on a cell. */
  isFrozen(at: number): boolean {
    return this.terrain[at] === Terrain.water && (this.levels[at] ?? 0) > 0;
  }

  /** Whether a flood is over a cell. */
  isFlooded(at: number): boolean {
    return this.flooded.has(at);
  }

  /** The cell at a point of the screen. */
  cellAt(x: number, y: number): number {
    const point = toMap(this.camera, this.screen, x, y);
    const limit = (value: number, size: number) =>
      Math.min(size - 1, Math.max(0, Math.floor(value / CELL)));
    return limit(point.y, this.map.height) * this.map.width + limit(point.x, this.map.width);
  }

  /**
   * Lets the weather and the night come and go. Says whether the next image will be another one.
   * `time` is in ticks.
   */
  fade(time: number, seconds: number): boolean {
    const { frame, ground } = this;
    if (!frame) return ground.waiting;
    const dark = this.alwaysDay ? 0 : 1 - daylightAt(Math.floor(time)) / 100;
    const gold = this.alwaysDay ? 0 : goldAt(time);
    const disaster = frameDisaster(frame);
    const [weather, wind] = [frameWeather(frame), frameWind(frame)];
    const sky = this.sky.fade(
      { weather, wind, dark, gold, disaster: disaster?.kind },
      this.lively ? seconds : Infinity,
    );
    const fires = this.fireLights.fade(this.fires, seconds);
    return this.turmoil.fade(disaster, seconds, this.lively) || sky || fires || ground.waiting;
  }

  get currentFrame(): Int32Array | undefined {
    return this.frame;
  }

  get tick(): number {
    return this.frame ? frameTick(this.frame) : 0;
  }

  /** The current state of an animal, or `undefined` if it is not there anymore. */
  find(id: number): AnimalView | undefined {
    if (!this.frame) return undefined;
    const index = findAnimal(this.frame, id);
    return index < 0 ? undefined : readAnimal(this.frame, index, emptyView());
  }

  /** Where an animal is on the map, in pixels of the art. */
  locate(id: number, time: number): { x: number; y: number } | undefined {
    if (!this.frame) return undefined;
    const index = findAnimal(this.frame, id);
    if (index < 0) return undefined;
    const { animal, motion } = this.probe;
    readAnimal(this.frame, index, animal);
    return placeAnimal(animal, time, this.map.width, motion);
  }

  /** The animal at a point of the screen, or 0. */
  pick(left: number, top: number, time: number): number {
    if (!this.frame) return 0;
    const point = toMap(this.camera, this.screen, left, top);
    // At least as large as a fingertip.
    const reach = Math.max(10, 22 / this.camera.zoom);
    let nearest = Infinity;
    let found = 0;
    const { animal, motion } = this.probe;
    for (let index = 0; index < animalCount(this.frame); index++) {
      readAnimal(this.frame, index, animal);
      placeAnimal(animal, time, this.map.width, motion);
      const height = canFly(animal.species) ? this.wings.lastOf(animal.id) : 0;
      const body = this.sprites.animal(animal, 'stand', 1);
      // Large animals can also be touched further away from their middle.
      const [wide, high] = [body.width, body.height].map((side) => Math.max(0, side / 2 - 8));
      const x = Math.abs(motion.x - point.x);
      const y = Math.abs(motion.y - height - body.height / 2 - point.y);
      const outside = Math.hypot(Math.max(0, x - (wide ?? 0)), Math.max(0, y - (high ?? 0)));
      // Of two that are both below the finger, the closer one.
      const distance = outside + Math.hypot(x, y) / 10;
      if (outside < reach && distance < nearest) {
        nearest = distance;
        found = animal.id;
      }
    }
    return found;
  }

  /** The middle of the liveliest part of the map, in pixels of the art. */
  liveliest(): { x: number; y: number } {
    const cells: { x: number; y: number }[] = [];
    if (this.frame) {
      for (let index = 0; index < animalCount(this.frame); index++) {
        const { at } = readAnimal(this.frame, index, this.probe.animal);
        cells.push({ x: at % this.map.width, y: Math.floor(at / this.map.width) });
      }
    }
    const neighbors = (cell: { x: number; y: number }) =>
      cells.filter(({ x, y }) => Math.abs(x - cell.x) <= 10 && Math.abs(y - cell.y) <= 7).length;
    const [best] = cells
      .map((cell) => ({ cell, count: neighbors(cell) }))
      .sort((a, b) => b.count - a.count);
    const { x, y } = best?.cell ?? { x: this.map.width / 2, y: this.map.height / 2 };
    return { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL };
  }

  /** The ids of the next and the previous animal in the order of their ids, for the keyboard. */
  neighbor(id: number, direction: 1 | -1): number {
    if (!this.frame) return 0;
    const count = animalCount(this.frame);
    if (count === 0) return 0;
    const ids = Array.from({ length: count }, (_, index) =>
      this.frame ? readAnimal(this.frame, index, this.probe.animal).id : 0,
    );
    if (direction > 0) return ids.find((other) => other > id) ?? ids[0] ?? 0;
    return ids.findLast((other) => other < id) ?? ids.at(-1) ?? 0;
  }

  /** What there is to hear. */
  lookAround(): Surroundings | null {
    const { frame, map, terrain, camera, screen, alwaysDay } = this;
    if (!frame || screen.width === 0 || screen.height === 0) return null;
    const land = {
      ...{ map, terrain, fires: this.fires.values() },
      isOpenWater: (at: number) => this.scenery.isOpenWater(at),
      isFlooded: (at: number) => this.isFlooded(at),
    };
    return lookAround(land, frame, camera, screen, alwaysDay, this.probe.animal);
  }

  /** Draws the whole map onto a small canvas. */
  drawMiniature(context: CanvasRenderingContext2D): void {
    this.miniature.draw(context, this.frame, this.selected, window.devicePixelRatio);
  }

  /** Draws what is on the screen, without the ring and the marks, and gives it back as a PNG. */
  photograph(time: number, beat: number): Promise<Blob | null> {
    const { bare } = this;
    this.bare = true;
    this.draw(time, beat);
    this.bare = bare;
    // At once: a graphics card forgets its picture as soon as the browser has shown it.
    return new Promise((resolve) => {
      this.easel.painter.canvas.toBlob(resolve, 'image/png');
    });
  }

  /** `time` is in ticks. `beat` is in seconds: it is the same at every speed. */
  draw(time: number, beat: number): void {
    const { map, screen } = this;
    if (screen.width === 0 || screen.height === 0) return;
    const { painter } = this.easel;
    const ratio = window.devicePixelRatio;
    const [width, height] = [Math.round(screen.width * ratio), Math.round(screen.height * ratio)];
    this.camera = limitCamera(this.camera, screen, map);
    const zoom = this.camera.zoom * ratio;
    const detailed = zoom >= DETAIL_ZOOM;
    this.far = !detailed;
    const shake = this.lively ? this.turmoil.shake(time, beat) : NO_SHAKE;
    const left = Math.round(width / 2 - this.camera.x * zoom + shake[0] * ratio);
    const top = Math.round(height / 2 - this.camera.y * zoom + shake[1] * ratio);
    const side = CELL * zoom;
    const bounds: Bounds = {
      x0: Math.max(0, Math.floor(-left / side)),
      x1: Math.min(map.width, Math.ceil((width - left) / side)),
      // Shadows reach down from the row above, and trees up from the two rows below.
      y0: Math.max(0, Math.floor(-top / side) - 1),
      y1: Math.min(map.height, Math.ceil((height - top) / side) + 2),
    };
    const { sky, lively, turmoil } = this;
    const wind = lively ? { side: sky.side, force: sky.force } : { side: 0, force: 0 };
    const sun = sunAt(time, sky.clear, this.alwaysDay || !lively);
    painter.start({
      ...{ width, height, left, top, zoom, bounds, sun, wind },
      beat: lively ? beat : null,
    });
    this.ground.paint(bounds, painter.putGround);
    painter.drawGround(this.lively ? Math.floor(beat * 1.1) % RIPPLE_STEPS : 0);
    this.collect(-left / zoom, -top / zoom, width / zoom, height / zoom, time);
    this.drawBelow(ratio, time);
    if (detailed) this.drawPrints(bounds, time);
    if (lively) this.drawRings(zoom, beat);
    turmoil.drawQuake(painter, time, beat, zoom, lively);
    this.drawStanding(bounds, ratio, time, beat);
    this.drawBirds(ratio, time);
    turmoil.drawTornado(painter, beat, lively);
    if (detailed && lively) this.drawFlying(bounds, time, beat);
    this.drawLights(bounds, time, lively ? beat : 0, detailed);
    this.drawSigns();
    turmoil.drawBolt(painter, lively);
    this.sky.draw(painter, width, height, ratio, this.lively ? beat : 0);
    if (!this.bare) {
      for (const { brush, cells } of this.sketches) {
        const color = SKETCH_COLORS[brush] ?? LIGHT;
        this.easel.painter.cover(color, 0.55, this.boxesOf(cells, left, top, zoom));
        this.drawOutline(cells, [[LIGHT, 1.5]], left, top, zoom, ratio);
      }
      for (const { at, size } of this.marks.values()) {
        const cells = brushCells(map, at, size);
        this.drawOutline(cells, MARK, left, top, zoom, ratio);
      }
    }
    painter.finish();
  }

  private readonly fill: Fill = (color, x, y, width, height) => {
    this.easel.painter.fill(color, x, y, width, height);
  };

  private drawPrints({ x0, x1, y0, y1 }: Bounds, time: number): void {
    this.tracks.each(time, (at, x, y, large, old) => {
      if (x < x0 * CELL || x >= x1 * CELL || y < y0 * CELL || y >= y1 * CELL) return;
      if (!this.isSoft(at)) return;
      const colors = PRINTS[this.scenery.isSnowy(at) ? 'snow' : 'sand'];
      this.fill(colors[old ? 1 : 0], x, y, large ? 2 : 1, 1);
    });
  }

  /** The water moves where someone drinks. */
  private drawRings(zoom: number, beat: number): void {
    const { width } = this.map;
    for (const { animal } of this.visible) {
      const { at, activity, facing, id } = animal;
      if (activity !== 'drink') continue;
      // Never the cell at the other end of the row before or after this one.
      const beside = (cell: number) => Math.floor(cell / width) === Math.floor(at / width);
      const next = [at + facing, at + width, at - width, at - facing].find(
        (cell, index) => (index % 3 > 0 || beside(cell)) && this.scenery.isOpenWater(cell),
      );
      if (next === undefined) continue;
      const [x, y] = [((next % width) + 0.5) * CELL, (Math.floor(next / width) + 0.5) * CELL];
      for (const half of [0, 0.5]) {
        const wide = (beat * 0.45 + id * 0.13 + half) % 1;
        const thickness = zoom * (1 - wide) * 0.9;
        this.easel.painter.ring('#b5dcef', x, y, 1 + wide * 6, 0.6 + wide * 3.4, thickness);
      }
    }
  }

  /** Butterflies, leaves and seeds. */
  private drawFlying(bounds: Bounds, time: number, beat: number): void {
    const { map, sky, scenery } = this;
    const season = seasonAt(Math.floor(time));
    if (season === 'winter') return;
    if (season !== 'autumn' && sky.clear > 0.5) {
      drawButterflies(bounds, map.width, beat, this.isThick, this.fill);
    }
    if (season === 'summer') return;
    const leavesAt = (at: number) => scenery.leavesAt(at);
    drawFalling(bounds, map.width, beat, sky.side, season === 'spring', leavesAt, this.fill);
  }

  /** Whether there is thick grass. */
  private readonly isThick = (at: number): boolean =>
    this.terrain[at] === Terrain.meadow && (this.levels[at] ?? 0) >= 3 && !this.scenery.isSnowy(at);

  /** The light of the sky, of fires and of fireflies, and what shines itself. */
  private drawLights(bounds: Bounds, time: number, beat: number, detailed: boolean): void {
    const { sky, lights, map } = this;
    lights.length = 0;
    // Their light also reaches the screen from further away.
    this.fireLights.each(bounds.y0 - 3, bounds.y1 + 3, (light) => lights.push(light));
    const summer = seasonAt(Math.floor(time)) === 'summer';
    // They come out one after the other, and not at all in the rain.
    const clear = Math.min(1, Math.max(0, (sky.dark - 0.5) * 2.5)) * (1 - sky.clouds);
    const flies = lights.length;
    if (detailed && summer && clear > 0) {
      eachFirefly(bounds, map.width, beat, this.isThick, (x, y) => {
        lights.push(fireflyLight(x, y, clear));
      });
    }
    const { painter } = this.easel;
    painter.light(sky.ambient, lights);
    if (clear > 0.5) {
      for (const { x, y } of lights.slice(flies)) {
        this.fill('#b9b34f', x - 1, y, 3, 1);
        this.fill('#b9b34f', x, y - 1, 1, 3);
        this.fill('#fff3a0', x, y, 1, 1);
      }
    }
    if (sky.dark > 0) this.drawGlow(bounds, beat);
  }

  /** The corners of cells lie on the same pixels as their neighbors, so that nothing shows through. */
  private boxesOf(cells: readonly number[], left: number, top: number, zoom: number): Box[] {
    const { width } = this.map;
    const edge = (origin: number, cell: number) => Math.round(origin + cell * CELL * zoom);
    return cells.map((at): Box => {
      const [column, row] = [at % width, Math.floor(at / width)];
      const [x, y] = [edge(left, column), edge(top, row)];
      return [x, y, edge(left, column + 1) - x, edge(top, row + 1) - y];
    });
  }

  private drawOutline(
    cells: readonly number[],
    strokes: Strokes,
    left: number,
    top: number,
    zoom: number,
    ratio: number,
  ): void {
    const edges = outline(this.map, cells);
    for (const [color, points] of strokes) {
      const thickness = Math.max(1, Math.round(points * ratio));
      const start = (origin: number, cell: number) =>
        Math.round(origin + cell * CELL * zoom) - Math.floor(thickness / 2);
      const boxes = edges.map(([x0, y0, x1, y1]): Box => {
        const [x, y] = [start(left, x0), start(top, y0)];
        return [x, y, start(left, x1) - x + thickness, start(top, y1) - y + thickness];
      });
      this.easel.painter.cover(color, 1, boxes);
    }
  }

  /** Finds the animals on the screen, from back to front. */
  private collect(left: number, top: number, width: number, height: number, time: number): void {
    this.visible.length = 0;
    if (!this.frame) return;
    this.wings.tidy(time);
    this.gaits.tidy(time);
    for (let index = 0; index < animalCount(this.frame); index++) {
      const entry = (this.pool[this.visible.length] ??= newVisible());
      readAnimal(this.frame, index, entry.animal);
      const { x, y } = placeAnimal(entry.animal, time, this.map.width, entry.motion);
      if (entry.animal.activity === 'climb') this.leanOnTree(entry);
      this.liftOrSink(entry, time);
      const inside =
        x > left - MARGIN &&
        y > top - MARGIN &&
        x < left + width + MARGIN &&
        y < top + height + MARGIN;
      if (!inside) continue;
      this.gaits.follow(entry.animal, entry.motion, time, this.lively);
      this.visible.push(entry);
    }
    this.visible.sort((a, b) => a.motion.y - b.motion.y);
  }

  /** Finds out who flies, sits on a tree or is in the water. */
  private liftOrSink(entry: Visible, time: number): void {
    const { animal, motion } = entry;
    const { from, at, species } = animal;
    entry.height = 0;
    entry.flying = false;
    // The place changes in the middle of a step.
    const here = motion.moving && motion.progress < 0.5 ? from : at;
    const water = this.terrain[here] === Terrain.water || this.flooded.has(here);
    entry.wet = water && TRAITS[species].lives !== 'land';
    if (!canFly(species)) return;
    entry.wet = false;
    const onTree = !motion.moving && this.terrain[at] === Terrain.tree;
    entry.height = this.wings.heightOf(animal, motion.moving, onTree ? CROWN : 0, time);
    entry.flying = motion.moving || entry.height > (onTree ? CROWN : 0) + 1;
    if (!onTree || entry.flying) return;
    // In front of its tree, but behind the next one.
    const foot = (Math.floor(at / this.map.width) + 1) * CELL + 1;
    entry.height += foot - motion.y;
    motion.y = foot;
  }

  /** Fish, frogs asleep under the ice, and the shadows right below animals and birds. */
  private drawBelow(ratio: number, time: number): void {
    const { painter } = this.easel;
    const sun = sunAt(time, 1, this.alwaysDay || !this.lively);
    for (const entry of this.visible) {
      const { animal, motion, height, flying } = entry;
      const shadow = this.sprites.shadow(animal.species, animal.adult);
      const half = shadow.height >> 1;
      // From far away, nobody sees the shadow of a mouse.
      const clear = shadow.width * this.camera.zoom * ratio >= 3;
      if (this.isSunken(entry)) this.drawAnimal(entry, ratio, time);
      else if (!clear) continue;
      else if (!flying) {
        if (entry.wet || height > 0) continue;
        eachMember(animal, time, this.lively, this.far, ({ x, y }) => {
          painter.stamp(shadow, motion.x + x, motion.y + y + half);
        });
      } else {
        const shift = height * SHADOW_SHIFT * sun.lean;
        eachMember(animal, time, this.lively, this.far, ({ x, y }) => {
          painter.stamp(shadow, motion.x + x + shift, motion.y + y + half, 0.85);
        });
      }
    }
  }

  private isSunken({ animal: { species, activity, at }, wet }: Visible): boolean {
    if (TRAITS[species].lives === 'water') return true;
    return wet && activity === 'hibernate' && this.isFrozen(at);
  }

  /** Birds in the air, above all trees. */
  private drawBirds(ratio: number, time: number): void {
    for (const entry of this.visible) if (entry.flying) this.drawAnimal(entry, ratio, time);
  }

  /** A climber sits on the side of a tree next to it, or in front of it. */
  private leanOnTree({ animal, motion }: Visible): void {
    const { width } = this.map;
    const { at, facing } = animal;
    const column = at % width;
    for (const side of [facing, -facing, 0]) {
      if (column + side < 0 || column + side >= width) continue;
      for (const row of side === 0 ? [-1, 1] : [0, -1, 1]) {
        if (this.terrain[at + row * width + side] !== Terrain.tree) continue;
        motion.x = (column + side * 0.62 + 0.5) * CELL;
        motion.y = (Math.floor(at / width) + row * 0.45 + 0.95) * CELL;
        return;
      }
    }
  }

  /** Draws all that stands on the ground, so that what is in front covers what is behind. */
  private drawStanding({ y0, y1 }: Bounds, ratio: number, time: number, beat: number): void {
    const { scenery, visible } = this;
    let next = 0;
    const animalsUpTo = (foot: number) => {
      for (; next < visible.length; next++) {
        const entry = visible[next];
        if (!entry || entry.motion.y > foot) return;
        if (entry.flying || this.isSunken(entry)) continue;
        this.drawAnimal(entry, ratio, time);
      }
    };
    for (let y = y0; y < y1; y++) {
      for (const strip of scenery.stripsOf(y)) {
        if (scenery.isEmpty(strip)) continue;
        animalsUpTo(strip.foot);
        this.easel.painter.drawStrip(strip);
      }
      const fires = this.fires.get(y);
      if (!fires || fires.size === 0) continue;
      animalsUpTo((y + 1) * CELL);
      for (const at of fires) this.drawFire(at, beat);
    }
    animalsUpTo(Infinity);
  }

  /** Fires shine through the night. */
  private drawGlow({ y0, y1 }: Bounds, beat: number): void {
    for (const [y, fires] of this.fires) {
      if (y < y0 || y >= y1) continue;
      for (const at of fires) this.drawFlame(at, beat, this.sky.dark);
    }
  }

  /** Its shape changes about twice in a second, not together with its neighbors, and evenly bright. */
  private drawFire(at: number, beat: number): void {
    const { x, y } = this.drawFlame(at, beat, 1);
    if (at % 3 !== 0) return;
    const rise = ((this.lively ? beat : 0) / 3 + ((at * 11) % 20) / 20) % 1;
    const { painter } = this.easel;
    painter.stamp(this.sprites.smoke, x + rise * 6, y - 9 - rise * 22, 0.45 * (1 - rise));
  }

  private drawFlame(at: number, beat: number, alpha: number): { x: number; y: number } {
    const { flames } = this.sprites;
    const { x, y } = flameAt(at, this.map.width);
    const turn = Math.floor((this.lively ? beat : 0) * 2 + ((at * 7) % 10) / 10) + at;
    this.easel.painter.stamp(flames[turn % flames.length] as Sprite, x, y, alpha);
    return { x, y };
  }

  private drawAnimal(entry: Visible, ratio: number, time: number): void {
    const { painter } = this.easel;
    const { animal, motion, height, flying } = entry;
    const { species, adult, activity, facing, id } = animal;
    const { x, y } = motion;
    const shadow = this.sprites.shadow(species, adult);
    const size = shadow.width / 2;
    const swimming = entry.wet && !this.isFrozen(animal.at);
    if (id === this.selected && !this.bare) {
      const zoom = this.camera.zoom * ratio;
      const wide = TRAITS[species].flock ? size + 8 : size;
      for (const [color, thickness] of [
        [DARK, 2.4],
        [LIGHT, 1.2],
      ] as const) {
        const pixels = Math.max(thickness * 1.2, thickness * zoom * 0.7);
        painter.ring(color, x, y - height, wide + 4, wide * 0.45 + 2.5, pixels);
      }
    }

    const sunken = this.isSunken(entry);
    const alpha = sunken ? this.clearness(animal.at) : 1;
    const legs = activity === 'hide' && species === 'frog' ? HIDDEN : LEGS;
    let lifted = 0;
    eachMember(animal, time, this.lively, this.far, (member) => {
      const { pose, picture, lift } = lookAt(animal, motion, time + member.phase, this.lively);
      lifted = lift;
      const sprite = this.sprites.animal(animal, pose, facing, picture);
      // No fish swims onto the shore: those that would stay close to the middle.
      const close = sunken && !this.isWater(x + member.x * 1.4, y + member.y) ? 0.25 : 1;
      const [left, foot] = [x + member.x * close, y + member.y * close];
      if (swimming && alpha === 1) {
        // What is below the water is cut off. Who sleeps has no legs to be seen.
        const under = pose === 'sleep' || !adult ? 1 : legs;
        const part = { ...sprite, height: Math.max(2, sprite.height - under) };
        painter.stamp(part, left, foot - lift);
        return;
      }
      if (!flying && alpha === 1 && height === 0) painter.castShadow(sprite, left, foot);
      painter.stamp(sprite, left, foot - lift - height, alpha);
    });
    const head = y - height - lifted - this.sprites.animal(animal, 'stand', 1).height - 2;
    if (activity === 'flee') this.sign(x, head, 'alarm');
    else if (activity === 'court') this.sign(x, head, 'heart');
    else if (activity === 'rest' || activity === 'hibernate') {
      const drift = this.lively ? (time / 6 + id) % 4 : 1;
      const back = this.sprites.animal(animal, 'sleep', 1).height;
      this.sign(x + size * 1.3 * facing + drift, y - height - back - 3 - drift, 'sleep');
    }
  }

  /** Whether there is water at a point, which is given in pixels of the art. */
  private isWater(x: number, y: number): boolean {
    const { width } = this.map;
    const column = Math.floor(x / CELL);
    if (column < 0 || column >= width) return false;
    return this.terrain[Math.floor(y / CELL) * width + column] === Terrain.water;
  }

  private clearness(at: number): number {
    if (this.isFrozen(at)) return CLEARNESS.ice;
    return isReed({ ...this.map, terrain: this.terrain }, at) ? CLEARNESS.reeds : CLEARNESS.open;
  }

  /** A small sign above an animal. */
  private sign(x: number, y: number, kind: keyof typeof SIGNS): void {
    this.signs.push({ x, y, kind });
  }

  /** They are not a part of the world: no tree is in front of them, and no night makes them dark. */
  private drawSigns(): void {
    for (const { x, y, kind } of this.signs) {
      const { color, pixels } = SIGNS[kind];
      for (const [dx, dy, width, height] of pixels) {
        this.fill(color, x + dx, y + dy, width, height);
      }
    }
    this.signs.length = 0;
  }
}

const SIGNS = {
  alarm: {
    color: '#fffaf0',
    pixels: [
      [-1, -5, 2, 4],
      [-1, 0, 2, 2],
    ],
  },
  heart: {
    color: '#d6455d',
    pixels: [
      [-3, -4, 2, 2],
      [1, -4, 2, 2],
      [-3, -3, 6, 2],
      [-2, -1, 4, 1],
      [-1, 0, 2, 1],
    ],
  },
  sleep: {
    color: '#fffaf0',
    pixels: [
      [0, -4, 4, 1],
      [2, -3, 1, 1],
      [1, -2, 1, 1],
      [0, -1, 4, 1],
    ],
  },
} as const;

function newVisible(): Visible {
  return { animal: emptyView(), motion: newMotion(), height: 0, flying: false, wet: false };
}
