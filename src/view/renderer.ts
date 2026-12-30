import {
  animalCount,
  emptyView,
  findAnimal,
  frameTick,
  readAnimal,
  readChanges,
  readLook,
  type AnimalView,
} from '../live/frame.ts';
import { Terrain, brushCells, type BrushSize, type Weather } from '../sim/index.ts';
import { outline } from './brush.ts';
import { CELL, limitCamera, toMap, type Camera, type Size } from './camera.ts';
import { Ground } from './ground.ts';
import { placeAnimal, type Motion } from './motion.ts';
import { Scenery } from './scenery.ts';
import { Sky } from './weather.ts';
import { getSprites, type Pose, type Sprite, type Sprites } from './sprites.ts';

interface Visible {
  animal: AnimalView;
  motion: Motion;
}

const RIPPLE = '#79bade';

/** Draws a world onto a canvas. Knows nothing about controls. */
export class Renderer {
  camera: Camera;
  /** The animal that has a ring around it, or 0. */
  selected = 0;
  /** Where a brush is, or a place that is shown. */
  readonly marks = new Map<'brush' | 'place', { at: number; size: BrushSize }>();
  /** Without it, water, fire and rain are still and animals do not bob. */
  lively = true;

  private readonly sprites: Sprites = getSprites();
  private readonly ground: Ground;
  private readonly scenery: Scenery;
  private readonly sky = new Sky();
  private readonly context: CanvasRenderingContext2D;
  private readonly terrain: Uint8Array;
  private readonly levels: Uint8Array;
  /** The burning cells of each row. */
  private readonly fires = new Map<number, Set<number>>();
  private frame: Int32Array<ArrayBuffer> | undefined;
  /** These are used again for every image. */
  private readonly pool: Visible[] = [];
  private readonly visible: Visible[] = [];
  private readonly probe: Visible = { animal: emptyView(), motion: newMotion() };
  private ratio = 1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly map: Size,
    looks: Uint8Array,
  ) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser cannot draw on a canvas');
    this.context = context;
    this.terrain = looks.map((look) => readLook(look).kind);
    this.levels = looks.map((look) => readLook(look).level);
    looks.forEach((look, at) => {
      if (readLook(look).burning) this.addFire(at);
    });
    this.ground = new Ground(map, this.terrain, this.levels);
    this.scenery = new Scenery(map, this.terrain, this.levels);
    this.camera = { x: (map.width * CELL) / 2, y: (map.height * CELL) / 2, zoom: 1 };
  }

  /** The size of the canvas on the page. */
  get screen(): Size {
    return { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
  }

  /** Takes over a new frame, and gives back the one before. */
  setFrame(frame: Int32Array<ArrayBuffer>): Int32Array<ArrayBuffer> | undefined {
    const before = this.frame;
    this.frame = frame;
    readChanges(frame, (at, look) => {
      this.changeCell(at, look);
    });
    return before;
  }

  private changeCell(at: number, look: number): void {
    const { kind, level, burning } = readLook(look);
    const before = this.terrain[at] ?? 0;
    this.terrain[at] = kind;
    this.levels[at] = level;
    this.ground.update(at, kind !== before);
    this.scenery.update(at, before);

    const fires = this.fires.get(Math.floor(at / this.map.width));
    if (burning) this.addFire(at);
    else if (fires?.delete(at) && level === 0 && (kind === before || kind === Terrain.burnt)) {
      this.ground.char(at);
    }
  }

  private addFire(at: number): void {
    const row = Math.floor(at / this.map.width);
    this.fires.set(row, (this.fires.get(row) ?? new Set()).add(at));
  }

  /** The ground of a cell. */
  kindAt(at: number): number {
    return this.terrain[at] ?? 0;
  }

  /** The cell at a point of the screen. */
  cellAt(x: number, y: number): number {
    const point = toMap(this.camera, this.screen, x, y);
    const limit = (value: number, size: number) =>
      Math.min(size - 1, Math.max(0, Math.floor(value / CELL)));
    return limit(point.y, this.map.height) * this.map.width + limit(point.x, this.map.width);
  }

  /** Lets the weather come and go. Says whether the next image will be another one. */
  fade(weather: Weather, seconds: number): boolean {
    return this.sky.fade(weather, this.lively ? seconds : Infinity) || this.ground.waiting;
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
  pick(x: number, y: number, time: number): number {
    if (!this.frame) return 0;
    const point = toMap(this.camera, this.screen, x, y);
    // At least as large as a fingertip.
    let nearest = Math.max(10, 22 / this.camera.zoom);
    let found = 0;
    const { animal, motion } = this.probe;
    for (let index = 0; index < animalCount(this.frame); index++) {
      readAnimal(this.frame, index, animal);
      placeAnimal(animal, time, this.map.width, motion);
      const distance = Math.hypot(motion.x - point.x, motion.y - 5 - point.y);
      if (distance < nearest) {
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

  /** `time` is in ticks. `beat` is in seconds: it is the same at every speed. */
  draw(time: number, beat: number): void {
    const { canvas, context, map } = this;
    const { width, height } = this.screen;
    if (width === 0 || height === 0) return;
    this.ratio = window.devicePixelRatio;
    const [wide, high] = [Math.round(width * this.ratio), Math.round(height * this.ratio)];
    if (canvas.width !== wide || canvas.height !== high) {
      canvas.width = wide;
      canvas.height = high;
    }
    this.camera = limitCamera(this.camera, { width, height }, map);
    const zoom = this.camera.zoom * this.ratio;
    const left = Math.round(wide / 2 - this.camera.x * zoom);
    const top = Math.round(high / 2 - this.camera.y * zoom);
    context.imageSmoothingEnabled = zoom < 1;
    this.ground.draw(context, left, top, zoom);
    this.drawRipples(left, top, zoom, beat);
    this.collect(left, top, zoom, time);
    this.drawStanding(left, top, zoom, time, beat);
    this.sky.draw(context, this.ratio, this.lively ? beat : 0);
    for (const { at, size } of this.marks.values()) this.drawMark(at, size, left, top, zoom);
  }

  private drawMark(at: number, size: BrushSize, left: number, top: number, zoom: number): void {
    const { context, map, ratio } = this;
    context.beginPath();
    for (const [x0, y0, x1, y1] of outline(map, brushCells(map, at, size))) {
      context.moveTo(Math.round(left + x0 * CELL * zoom), Math.round(top + y0 * CELL * zoom));
      context.lineTo(Math.round(left + x1 * CELL * zoom), Math.round(top + y1 * CELL * zoom));
    }
    // Dark and light, to be seen on any ground.
    context.lineCap = 'square';
    for (const [color, thickness] of [
      ['#24302a', 5],
      ['#fffaf0', 2],
    ] as const) {
      context.strokeStyle = color;
      context.lineWidth = thickness * ratio;
      context.stroke();
    }
  }

  private drawRipples(left: number, top: number, zoom: number, beat: number): void {
    const { context, map, terrain } = this;
    const step = this.lively ? Math.floor(beat * 1.1) : 0;
    const [x0, x1, y0, y1] = this.bounds(left, top, zoom);
    context.fillStyle = RIPPLE;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (terrain[y * map.width + x] !== Terrain.water || (x * 7 + y * 13 + step) % 23 > 1) {
          continue;
        }
        context.fillRect(
          Math.round(left + (x * CELL + 4) * zoom),
          Math.round(top + (y * CELL + 7) * zoom),
          Math.ceil(7 * zoom),
          Math.ceil(zoom),
        );
      }
    }
  }

  /** The cells on the screen, with some more below for what is taller than a cell. */
  private bounds(left: number, top: number, zoom: number): [number, number, number, number] {
    const side = CELL * zoom;
    return [
      Math.max(0, Math.floor(-left / side)),
      Math.min(this.map.width, Math.ceil((this.canvas.width - left) / side)),
      Math.max(0, Math.floor(-top / side)),
      Math.min(this.map.height, Math.ceil((this.canvas.height - top) / side) + 1),
    ];
  }

  /** Finds the animals on the screen, from back to front. */
  private collect(left: number, top: number, zoom: number, time: number): void {
    this.visible.length = 0;
    if (!this.frame) return;
    const margin = 20 * zoom;
    for (let index = 0; index < animalCount(this.frame); index++) {
      const entry = (this.pool[this.visible.length] ??= {
        animal: emptyView(),
        motion: newMotion(),
      });
      readAnimal(this.frame, index, entry.animal);
      const { x, y } = placeAnimal(entry.animal, time, this.map.width, entry.motion);
      const [sx, sy] = [left + x * zoom, top + y * zoom];
      if (
        sx > -margin &&
        sy > -margin &&
        sx < this.canvas.width + margin &&
        sy < this.canvas.height + margin
      ) {
        this.visible.push(entry);
      }
    }
    this.visible.sort((a, b) => a.motion.y - b.motion.y);
  }

  /** Draws all that stands on the ground, so that what is in front covers what is behind. */
  private drawStanding(left: number, top: number, zoom: number, time: number, beat: number): void {
    const [, , y0, y1] = this.bounds(left, top, zoom);
    let next = 0;
    const animalsUpTo = (foot: number) => {
      for (; next < this.visible.length; next++) {
        const entry = this.visible[next];
        if (!entry || entry.motion.y > foot) return;
        this.drawAnimal(entry, left, top, zoom, time);
      }
    };
    for (let y = y0; y < y1; y++) {
      for (const strip of this.scenery.rowOf(y)) {
        animalsUpTo(strip.foot);
        this.scenery.draw(this.context, strip, left, top, zoom);
      }
      const fires = this.fires.get(y);
      if (!fires || fires.size === 0) continue;
      animalsUpTo((y + 1) * CELL);
      for (const at of fires) this.drawFire(at, left, top, zoom, beat);
    }
    animalsUpTo(Infinity);
  }

  /** Its shape changes about twice in a second, not together with its neighbors, and evenly bright. */
  private drawFire(at: number, left: number, top: number, zoom: number, beat: number): void {
    const { flames, smoke } = this.sprites;
    const time = this.lively ? beat : 0;
    // Not all in a line.
    const x = ((at % this.map.width) + 0.5) * CELL + ((at * 29) % 9) - 4;
    const y = (Math.floor(at / this.map.width) + 0.9) * CELL + ((at * 17) % 7) - 4;
    const turn = Math.floor(time * 2 + ((at * 7) % 10) / 10) + at;
    this.stamp(flames[turn % flames.length] as Sprite, left, top, zoom, x, y);
    if (at % 3 !== 0) return;
    const rise = (time / 3 + ((at * 11) % 20) / 20) % 1;
    this.context.globalAlpha = 0.45 * (1 - rise);
    this.stamp(smoke, left, top, zoom, x + rise * 6, y - 9 - rise * 22);
    this.context.globalAlpha = 1;
  }

  private drawAnimal(
    { animal, motion }: Visible,
    left: number,
    top: number,
    zoom: number,
    time: number,
  ): void {
    const { context } = this;
    const { species, adult, activity, facing, id } = animal;
    const { x, y } = motion;
    const [sx, sy] = [left + x * zoom, top + y * zoom];
    const shadow = this.sprites.shadow(species, adult);
    const size = shadow.width / 2;
    this.stamp(shadow, left, top, zoom, x, y + 1);
    if (id === this.selected) {
      for (const [color, thickness] of [
        ['#24302a', 2.4],
        ['#fffaf0', 1.2],
      ] as const) {
        context.strokeStyle = color;
        context.lineWidth = Math.max(thickness * 1.2, thickness * zoom * 0.7);
        context.beginPath();
        context.ellipse(sx, sy, (size + 4) * zoom, (size * 0.45 + 2.5) * zoom, 0, 0, Math.PI * 2);
        context.stroke();
      }
    }

    const eating =
      activity === 'graze' || activity === 'pick' || activity === 'drink' || activity === 'eat';
    // Chewing: the head goes up and down.
    const chewing = this.lively && Math.floor(time / 3 + id) % 3 === 0;
    let pose: Pose = 'stand';
    let lift = 0;
    if (motion.moving) {
      if (species === 'rabbit') {
        pose = motion.progress > 0.2 && motion.progress < 0.8 ? 'stride' : 'walk';
        if (this.lively) lift = Math.sin(motion.progress * Math.PI) * (adult ? 5 : 3);
      } else {
        const running = activity === 'hunt' || activity === 'flee';
        const beats = running ? 4 : 2;
        const beat = Math.floor(motion.progress * beats + (animal.at % 2));
        pose = beat % 2 === 0 ? (running ? 'stride' : 'walk') : 'stand';
        if (this.lively && running) lift = beat % 2;
      }
    } else if (activity === 'rest') pose = 'sleep';
    else if (eating && !chewing) pose = 'eat';

    this.stamp(this.sprites.animal(species, adult, pose, facing), left, top, zoom, x, y - lift);
    const head = y - this.sprites.animal(species, adult, 'stand', 1).height - 2;
    if (activity === 'flee') this.sign(left, top, zoom, x, head, 'alarm');
    else if (activity === 'court') this.sign(left, top, zoom, x, head, 'heart');
    else if (activity === 'rest') {
      const drift = this.lively ? (time / 6 + id) % 4 : 1;
      this.sign(left, top, zoom, x + size * 1.3 * facing + drift, y - 9 - drift, 'sleep');
    }
  }

  /** Draws a sprite that stands on a point of the map. */
  private stamp(
    sprite: Sprite,
    left: number,
    top: number,
    zoom: number,
    x: number,
    y: number,
  ): void {
    this.context.drawImage(
      this.sprites.atlas,
      sprite.x,
      sprite.y,
      sprite.width,
      sprite.height,
      Math.round(left + (x - sprite.width / 2) * zoom),
      Math.round(top + (y - sprite.height + 1) * zoom),
      Math.round(sprite.width * zoom),
      Math.round(sprite.height * zoom),
    );
  }

  /** A small sign above an animal. */
  private sign(
    left: number,
    top: number,
    zoom: number,
    x: number,
    y: number,
    kind: keyof typeof SIGNS,
  ): void {
    const { color, pixels } = SIGNS[kind];
    this.context.fillStyle = color;
    for (const [dx, dy, w, h] of pixels) {
      this.context.fillRect(
        Math.round(left + (x + dx) * zoom),
        Math.round(top + (y + dy) * zoom),
        Math.ceil(w * zoom),
        Math.ceil(h * zoom),
      );
    }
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
      [0, -3, 3, 1],
      [1, -2, 1, 1],
      [0, -1, 3, 1],
    ],
  },
} as const;

function newMotion(): Motion {
  return { x: 0, y: 0, moving: false, progress: 0 };
}
