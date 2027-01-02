import { Chronicle, type Entry } from '../live/chronicle.ts';
import { advanceClock } from '../live/clock.ts';
import { record, startHistory, type HistoryState } from '../live/history.ts';
import type { Progress } from '../live/progress.ts';
import type { Engine, FromWorker, Speed, ToWorker } from '../live/protocol.ts';
import {
  canUndo,
  countSpecies,
  frameDisaster,
  frameTick,
  frameWeather,
  frameWind,
  type AnimalView,
  type Wind,
} from '../live/frame.ts';
import {
  DEFAULT_SETTINGS,
  SPECIES,
  forSpecies,
  isNight,
  seasonAt,
  type Brush,
  type BrushSize,
  type Cause,
  type DisasterKind,
  type Season,
  type Species,
  type Weather,
  type Settings,
  type Snapshot,
  type WorldEvent,
} from '../sim/index.ts';
import { cellsBetween, neighborCell } from './brush.ts';
import { CELL, MAX_ZOOM, limitCamera, minZoom, nextZoom, snapZoom, zoomAt } from './camera.ts';
import { Renderer } from './renderer.ts';
import { prepareSprites } from './sprites.ts';
import type { Surroundings } from './surroundings.ts';

export type Ending = Cause | 'caught';

/** Disasters that begin where the user wants them. All others are everywhere. */
export type PlacedDisaster = Extract<DisasterKind, 'tornado' | 'quake'>;
const PLACED: readonly string[] = ['tornado', 'quake'] satisfies PlacedDisaster[];
export type ToolKind = Brush | PlacedDisaster;
const isDisaster = (tool: ToolKind): tool is PlacedDisaster => PLACED.includes(tool);

export interface Tool {
  brush: ToolKind;
  size: BrushSize;
}

/** What the controls show. */
export interface StageState {
  status: 'loading' | 'running' | 'failed';
  counts: Record<Species, number>;
  /** The animal that was chosen, as it was when it was last seen. */
  chosen: AnimalView | null;
  /** Whom the chosen animal hunts, or what caught it. */
  other: Species | null;
  /** How the life of the chosen animal ended. */
  ending: Ending | null;
  /** Whether the camera stays with the chosen animal. */
  tracking: boolean;
  weather: Weather;
  season: Season;
  night: boolean;
  wind: Wind;
  /** The disaster of now, and where it is. */
  disaster: { kind: DisasterKind; at: number } | null;
  canUndo: boolean;
  /** What happened, from the newest to the oldest. */
  entries: readonly Entry[];
  /** Where the brush is while it is moved with the keyboard, and what is there. */
  cursor: {
    at: number;
    kind: number;
    frozen: boolean;
    flooded: boolean;
    column: number;
    row: number;
  } | null;
  settings: Settings;
  history: HistoryState;
  /** Whether the graphics card can draw the map. Otherwise it is always drawn in the plain way. */
  capable: boolean;
}

/** What shows the whole map: a canvas, and the frame around what is on the screen. */
export interface Overview {
  canvas: HTMLCanvasElement;
  frame: HTMLElement;
}

export const INITIAL_STATE: StageState = {
  status: 'loading',
  counts: forSpecies(() => 0),
  chosen: null,
  other: null,
  ending: null,
  tracking: false,
  weather: 'clear',
  season: 'spring',
  night: false,
  wind: { direction: 0, strength: 0 },
  disaster: null,
  canUndo: false,
  entries: [],
  cursor: null,
  settings: DEFAULT_SETTINGS,
  history: startHistory(forSpecies(() => 0)),
  capable: true,
};

/** Milliseconds between two updates of the controls. The map itself is drawn for every image. */
const REPORT_PAUSE = 200;
/** A pointer that moves less than this many pixels is a click. */
const CLICK_SLOP = 6;
/** Pixels of the screen in a second, while an arrow key is held down. */
const KEY_SPEED = 700;
const WHEEL_STEP = 80;
/** Milliseconds that a place on the map stays marked. */
const MARK_TIME = 3000;
/** Animals and fires are not put closer together than this while the brush is moving. */
const SPACING = 3;

interface Pointer {
  x: number;
  y: number;
  /** Moves the map, even with a brush in the hand. */
  pan: boolean;
}

interface Line {
  id: number;
  /** The last cell of the line. */
  at: number;
  /** The last cell where something was put. */
  placed: number;
}

const STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Animals are put on single cells. */
const isSpecies = ({ brush }: Tool) => (SPECIES as readonly string[]).includes(brush);
const isSpaced = (tool: Tool) => isSpecies(tool) || tool.brush === 'fire';
const markSize = (tool: Tool): BrushSize => {
  if (isDisaster(tool.brush)) return 1;
  return isSpecies(tool) ? 0 : tool.size;
};

const groundAt = (renderer: Renderer, at: number) => ({
  kind: renderer.kindAt(at),
  frozen: renderer.isFrozen(at),
  flooded: renderer.isFlooded(at),
});

/** Shows a world on the page while it runs, and lets the user move around in it. */
export class Stage {
  private readonly end = new AbortController();
  private renderer: Renderer | undefined;
  private state: StageState;
  /** Whether the user has changed something. */
  touched = false;
  private speed: Speed = 0;
  private lively = true;
  private alwaysDay = false;
  private bare = false;
  /** The time on the screen, in ticks. */
  private time = 0;
  private before = 0;
  private reported = 0;
  private request = 0;
  /** What the last image showed, to leave out images that would be the same. */
  private drawn = '';
  private stale = true;
  /** The animal that was chosen last, to go on from there. */
  private last = 0;
  /** Where a zoom is going to: its size, and the point of the screen that stays where it is. */
  private zooming: { zoom: number; x: number; y: number } | undefined;
  private wheel = 0;
  /** Where the camera is going to. */
  private gliding: { x: number; y: number; zoom: number } | undefined;
  private readonly pointers = new Map<number, Pointer>();
  /** How far the pointers have moved since the first one went down. */
  private travelled = 0;
  /** Two fingers were on the map, and at least one of them still is. */
  private pinched = false;
  private readonly held = new Set<string>();
  /** Seconds that were shown, without the pauses. The same at every speed. */
  private beat = 0;
  /** In a world of many, it begins when one comes. */
  private chronicle: Chronicle | undefined;
  private history: HistoryState | undefined;
  /** Those who wait for a snapshot. */
  private waiting: ((world: Snapshot | null) => void)[] = [];
  private tool: Tool | null = null;
  private line: Line | undefined;
  private lines = 0;
  /** Cells that the brush went over since the last image. */
  private painted: number[] = [];
  private markEnds = 0;
  private overview: { context: CanvasRenderingContext2D; frame: HTMLElement } | undefined;
  /** Whether the animals on the overview have moved. */
  private moved = true;

  constructor(
    private readonly host: HTMLElement,
    private readonly engine: Engine,
    /** How far the world has come, or `null` if only others know. */
    progress: Progress | null,
    private simple: boolean,
    private readonly report: (state: StageState) => void,
  ) {
    this.state = INITIAL_STATE;
    if (progress) {
      const { world, chronicle, history } = progress;
      this.chronicle = new Chronicle(chronicle);
      this.history = history;
      this.state = { ...INITIAL_STATE, settings: world.settings, history };
    }
    // The world and the drawings get ready at the same time.
    let early: FromWorker[] | undefined = [];
    const fail = () => {
      this.update({ status: 'failed' });
      this.answer(null);
    };
    engine.listen((data) => {
      if (early) early.push(data);
      else this.receive(data);
    }, fail);
    prepareSprites().then(() => {
      if (this.end.signal.aborted) return;
      const first = early ?? [];
      early = undefined;
      for (const data of first) this.receive(data);
    }, fail);
    this.listen();
    this.request = requestAnimationFrame(this.loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.request);
    this.end.abort();
    this.engine.stop();
    this.renderer?.dispose();
    this.answer(null);
  }

  /** What there is to save, or `null` if the world has failed. */
  async save(): Promise<Progress | null> {
    if (this.state.status === 'failed' || this.end.signal.aborted) return null;
    const world = await new Promise<Snapshot | null>((resolve) => {
      this.waiting.push(resolve);
      this.send({ type: 'save' });
    });
    const { chronicle, history } = this;
    return world && chronicle && history ? { world, chronicle: chronicle.save(), history } : null;
  }

  private answer(world: Snapshot | null): void {
    for (const resolve of this.waiting.splice(0)) resolve(world);
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
    this.send({ type: 'speed', speed });
  }

  setLively(lively: boolean): void {
    this.lively = lively;
    this.stale = true;
    if (this.renderer) this.renderer.lively = lively;
  }

  /** Draws in a plain way that does not need the graphics card. */
  setSimple(simple: boolean): void {
    this.simple = simple;
    this.renderer?.setSimple(simple);
  }

  /** Leaves the nights out of the picture. The world itself stays the same. */
  setAlwaysDay(alwaysDay: boolean): void {
    this.alwaysDay = alwaysDay;
    if (this.renderer) this.renderer.alwaysDay = alwaysDay;
  }

  /** Shows the whole map somewhere, or nowhere with `null`. */
  setOverview(overview: Overview | null): void {
    const context = overview?.canvas.getContext('2d', { alpha: false });
    this.overview = overview && context ? { context, frame: overview.frame } : undefined;
    this.moved = true;
    this.stale = true;
    if (!this.overview || !this.renderer) return;
    // At once: until the next image, it would be black.
    this.renderer.drawMiniature(this.overview.context);
    this.frameOverview(this.renderer);
  }

  /** Moves the camera to a point of the map. Both numbers go from 0 to 1. */
  goTo(x: number, y: number): void {
    if (!this.renderer) return;
    if (this.state.tracking) this.setTracking(false);
    const { map, camera, screen } = this.renderer;
    const zoom = this.zooming?.zoom ?? camera.zoom;
    this.zooming = undefined;
    const middle = { x: x * map.width * CELL, y: y * map.height * CELL, zoom };
    // Where the camera can go. Otherwise it would never get there.
    this.gliding = limitCamera(middle, screen, map);
  }

  /** Zooms in or out by one step, around the middle of the screen. */
  zoom(direction: 1 | -1, x?: number, y?: number): void {
    if (!this.renderer) return;
    const { screen, camera, map } = this.renderer;
    this.gliding = undefined;
    const from = this.zooming?.zoom ?? camera.zoom;
    const zoom = nextZoom(from, direction, minZoom(screen, map), window.devicePixelRatio);
    this.zooming = { zoom, x: x ?? screen.width / 2, y: y ?? screen.height / 2 };
    if (!this.lively) this.jumpToZoom();
  }

  /** Takes a brush, or puts it away with `null`. */
  setTool(tool: Tool | null): void {
    this.endLine();
    this.tool = tool;
    this.stale = true;
    if (tool && this.state.tracking) this.setTracking(false);
    const mark = this.renderer?.marks.get('brush');
    if (tool && mark) mark.size = markSize(tool);
    if (!tool) this.hideBrush();
  }

  setWeather(weather: Weather): void {
    this.send({ type: 'act', action: { kind: 'weather', weather } });
  }

  /** Lets a disaster begin that is everywhere on the map. */
  startDisaster(disaster: Exclude<DisasterKind, PlacedDisaster>): void {
    this.send({ type: 'act', action: { kind: 'disaster', disaster, at: 0 } });
  }

  /** Ends the disaster of now. */
  calm(): void {
    this.send({ type: 'act', action: { kind: 'calm' } });
  }

  setSettings(settings: Settings): void {
    this.send({ type: 'act', action: { kind: 'settings', settings } });
    this.update({ settings });
  }

  undo(): void {
    this.endLine();
    this.send({ type: 'act', action: { kind: 'undo' } });
  }

  /** Shows nothing but the world. */
  setBare(bare: boolean): void {
    this.bare = bare;
    if (this.renderer) this.renderer.bare = bare;
    this.stale = true;
  }

  /** What is on the screen as a PNG, without anything that is not a part of the world. */
  async photograph(): Promise<Blob | null> {
    // The next image has the ring again.
    this.stale = true;
    return (await this.renderer?.photograph(this.time, this.beat)) ?? null;
  }

  /** What there is to hear, or `null` before there is a map. */
  lookAround(): Surroundings | null {
    return this.renderer?.lookAround() ?? null;
  }

  /** Shows a place on the map. */
  visit(at: number): void {
    if (!this.renderer) return;
    if (this.state.tracking) this.setTracking(false);
    const { map, camera } = this.renderer;
    this.zooming = undefined;
    this.gliding = {
      x: ((at % map.width) + 0.5) * CELL,
      y: (Math.floor(at / map.width) + 0.5) * CELL,
      zoom: Math.max(camera.zoom, snapZoom(2, window.devicePixelRatio)),
    };
    this.renderer.marks.set('place', { at, size: 1 });
    this.markEnds = performance.now() + MARK_TIME;
    this.stale = true;
  }

  private hideBrush(): void {
    this.renderer?.marks.delete('brush');
    this.stale = true;
    if (this.state.cursor) this.update({ cursor: null });
  }

  private showBrush(at: number): void {
    if (!this.renderer || !this.tool) return;
    const mark = this.renderer.marks.get('brush');
    if (mark?.at === at) return;
    this.renderer.marks.set('brush', { at, size: markSize(this.tool) });
    this.stale = true;
  }

  /** Draws on from the last cell of the line, or starts a new one. */
  private paintTo(at: number): void {
    const { renderer, tool } = this;
    if (!renderer || !tool) return;
    const { line } = this;
    if (!line) {
      this.line = { id: ++this.lines, at, placed: at };
      this.painted.push(at);
      return;
    }
    // It stays the one that began with the click.
    if (isDisaster(tool.brush)) return;
    for (const next of cellsBetween(renderer.map, line.at, at)) {
      line.at = next;
      if (isSpaced(tool)) {
        const between = cellsBetween(renderer.map, line.placed, next).length;
        if (between < SPACING) continue;
      }
      line.placed = next;
      this.painted.push(next);
    }
  }

  /** Sends what was painted since the last image, all at once. */
  private flush(): void {
    if (this.painted.length === 0 || !this.tool || !this.line) return;
    const { brush, size } = this.tool;
    const places = this.painted;
    this.painted = [];
    if (isDisaster(brush)) {
      const [at] = places;
      if (at !== undefined) {
        this.send({ type: 'act', action: { kind: 'disaster', disaster: brush, at } });
      }
      return;
    }
    this.send({
      type: 'act',
      action: { kind: 'brush', brush, size, stroke: this.line.id, places },
    });
  }

  private endLine(): void {
    this.flush();
    if (this.line) this.send({ type: 'lift' });
    this.line = undefined;
  }

  /** Moves the brush with the keyboard. The first time, it only appears. */
  private moveBrush(dx: number, dy: number, painting: boolean): void {
    const { renderer } = this;
    if (!renderer) return;
    const { screen, camera, map } = renderer;
    const { cursor } = this.state;
    const from = cursor?.at ?? renderer.cellAt(screen.width / 2, screen.height / 2);
    const at = cursor ? neighborCell(map, from, dx, dy) : from;
    if (painting) {
      if (!this.line) this.paintTo(from);
      this.paintTo(at);
    }
    this.showBrush(at);
    const [column, row] = [at % map.width, Math.floor(at / map.width)];
    this.update({ cursor: { at, ...groundAt(renderer, at), column, row } });
    // The map moves along when the brush gets close to the edge of the screen.
    this.gliding = undefined;
    const keep = (value: number, middle: number, size: number) => {
      const reach = Math.max(0, size / 2 / camera.zoom - 5 * CELL);
      return Math.min(value + reach, Math.max(value - reach, middle));
    };
    camera.x = keep((column + 0.5) * CELL, camera.x, screen.width);
    camera.y = keep((row + 0.5) * CELL, camera.y, screen.height);
  }

  /** Follows the next or the previous animal. */
  chooseNeighbor(direction: 1 | -1): void {
    if (!this.renderer) return;
    this.choose(this.renderer.neighbor(this.last, direction));
  }

  /** Follows an animal, or none with 0. */
  choose(id: number): void {
    if (!this.renderer) return;
    this.gliding = undefined;
    const chosen = this.renderer.find(id) ?? null;
    this.renderer.selected = chosen?.id ?? 0;
    if (chosen) this.last = chosen.id;
    this.stale = true;
    this.moved = true;
    this.update({
      chosen,
      other: this.findOther(chosen),
      ending: null,
      tracking: chosen !== null,
    });
  }

  private findOther(chosen: AnimalView | null): Species | null {
    return (chosen && this.renderer?.find(chosen.other)?.species) ?? null;
  }

  setTracking(tracking: boolean): void {
    this.update({ tracking });
  }

  private send(message: ToWorker, transfer: Transferable[] = []): void {
    if (message.type === 'act') this.touched = true;
    this.engine.send(message, transfer);
  }

  private update(changes: Partial<StageState>): void {
    this.state = { ...this.state, ...changes };
    this.report(this.state);
  }

  private receive(data: FromWorker): void {
    if (data.type === 'world') {
      this.renderer?.dispose();
      const map = { width: data.width, height: data.height };
      this.renderer = new Renderer(this.host, map, data.looks, this.simple, () => {
        this.stale = true;
        this.update({ capable: this.renderer?.capable ?? false });
      });
      this.renderer.lively = this.lively;
      this.renderer.alwaysDay = this.alwaysDay;
      this.renderer.bare = this.bare;
      this.update({ capable: this.renderer.capable });
      const { screen } = this.renderer;
      this.renderer.camera.zoom = snapZoom(screen.width < 700 ? 2 : 3, window.devicePixelRatio);
      return;
    }
    if (data.type === 'saved') {
      this.answer(data.world);
      return;
    }
    if (!this.renderer) return;
    if (data.type === 'sketches') {
      this.renderer.sketches = data.sketches;
      this.stale = true;
      return;
    }
    const used = this.renderer.setFrame(data.frame);
    if (used) this.send({ type: 'recycle', frame: used }, [used.buffer]);
    this.stale = true;
    this.moved = true;
    const { chosen, ending } = this.state;
    const counts = countSpecies(data.frame);
    if (this.history) this.history = record(this.history, this.renderer.tick, counts);
    // Nobody here knows what has happened before.
    this.chronicle ??= new Chronicle({ entries: [], firstborn: SPECIES, most: counts });
    if (data.events.length > 0) {
      const followed = chosen && !ending ? chosen.id : 0;
      this.chronicle.add(this.renderer.tick, data.events, counts, followed);
      this.watchEvents(data.events);
    }
    if (this.state.status === 'loading') {
      Object.assign(this.renderer.camera, this.renderer.liveliest());
      this.update({ status: 'running' });
      this.refresh();
    } else if (this.speed === 0) this.refresh();
  }

  /** Brings the controls up to date. */
  private refresh(): void {
    const frame = this.renderer?.currentFrame;
    if (!frame) return;
    const { chosen, ending, cursor } = this.state;
    const current = chosen && !ending ? this.renderer?.find(chosen.id) : undefined;
    const ground = cursor && this.renderer ? groundAt(this.renderer, cursor.at) : undefined;
    const disaster = frameDisaster(frame);
    const tick = frameTick(frame);
    this.update({
      counts: countSpecies(frame),
      weather: frameWeather(frame),
      season: seasonAt(tick),
      night: isNight(tick),
      wind: frameWind(frame),
      disaster: disaster && { kind: disaster.kind, at: disaster.at },
      canUndo: canUndo(frame),
      ...(this.chronicle && { entries: this.chronicle.entries }),
      ...(this.history && { history: this.history }),
      ...(current && { chosen: current, other: this.findOther(current) }),
      ...(cursor &&
        ground &&
        (ground.kind !== cursor.kind ||
          ground.frozen !== cursor.frozen ||
          ground.flooded !== cursor.flooded) && { cursor: { ...cursor, ...ground } }),
    });
  }

  private watchEvents(events: readonly WorldEvent[]): void {
    const id = this.state.chosen?.id;
    if (id === undefined || !this.renderer) return;
    for (const event of events) {
      if (event.kind === 'removed' && event.id === id) this.choose(0);
      if ((event.kind !== 'died' && event.kind !== 'caught') || event.id !== id) continue;
      this.renderer.selected = 0;
      this.update({
        ending: event.kind === 'caught' ? 'caught' : event.cause,
        other: event.kind === 'caught' ? event.hunter : null,
        tracking: false,
      });
    }
  }

  private readonly loop = (now: number): void => {
    this.request = requestAnimationFrame(this.loop);
    // After a pause of the browser, the world goes on from where it was.
    const seconds = Math.min((now - this.before) / 1000, 0.1);
    this.before = now;
    const { renderer } = this;
    if (!renderer) return;
    this.time = advanceClock(this.time, renderer.tick, seconds, this.speed);
    if (this.speed > 0) this.beat += seconds;
    this.moveCamera(renderer, seconds);
    this.flush();
    if (this.markEnds > 0 && now > this.markEnds) {
      this.markEnds = 0;
      this.stale = renderer.marks.delete('place') || this.stale;
    }
    if (renderer.fade(this.time, seconds)) this.stale = true;

    const { x, y, zoom } = renderer.camera;
    const { width, height } = renderer.screen;
    const image = [this.time, this.beat, x, y, zoom, width, height, window.devicePixelRatio].join();
    if (this.stale || image !== this.drawn) {
      renderer.draw(this.time, this.beat);
      this.frameOverview(renderer);
    }
    this.drawn = image;
    this.stale = false;

    if (now - this.reported < REPORT_PAUSE) return;
    if (this.moved && this.overview) renderer.drawMiniature(this.overview.context);
    this.moved = false;
    this.reported = now;
    if (this.speed > 0) this.refresh();
  };

  /** Shows on the overview what is on the screen. */
  private frameOverview({ camera, screen, map }: Renderer): void {
    if (!this.overview) return;
    const share = (size: number, all: number) => size / camera.zoom / (all * CELL);
    const [wide, high] = [share(screen.width, map.width), share(screen.height, map.height)];
    const percent = (value: number) => `${(value * 100).toFixed(3)}%`;
    const { style } = this.overview.frame;
    style.width = percent(wide);
    style.height = percent(high);
    style.left = percent(camera.x / (map.width * CELL) - wide / 2);
    style.top = percent(camera.y / (map.height * CELL) - high / 2);
  }

  private moveCamera(renderer: Renderer, seconds: number): void {
    const { screen, map } = renderer;
    if (this.zooming) {
      const { zoom, x, y } = this.zooming;
      const from = renderer.camera.zoom;
      const next = from * (zoom / from) ** (1 - Math.exp(-seconds * 14));
      if (Math.abs(next / zoom - 1) < 0.004) this.jumpToZoom();
      else renderer.camera = zoomAt(renderer.camera, screen, x, y, next);
    }
    if (this.gliding) {
      const { x, y, zoom } = this.gliding;
      const { camera } = renderer;
      const share = this.lively ? 1 - Math.exp(-seconds * 7) : 1;
      camera.zoom *= (zoom / camera.zoom) ** share;
      camera.x += (x - camera.x) * share;
      camera.y += (y - camera.y) * share;
      const left = Math.hypot(x - camera.x, y - camera.y) * zoom;
      if (left < 1 && Math.abs(camera.zoom / zoom - 1) < 0.004) {
        renderer.camera = { x, y, zoom };
        this.gliding = undefined;
      }
    }
    if (this.held.size > 0) {
      this.gliding = undefined;
      const way = (KEY_SPEED * seconds) / renderer.camera.zoom;
      const axis = (less: string, more: string) =>
        (this.held.has(more) ? way : 0) - (this.held.has(less) ? way : 0);
      renderer.camera.x += axis('ArrowLeft', 'ArrowRight');
      renderer.camera.y += axis('ArrowUp', 'ArrowDown');
    }
    if (this.state.tracking && this.state.chosen) {
      const place = renderer.locate(this.state.chosen.id, this.time);
      if (place) {
        const share = this.lively ? 1 - Math.exp(-seconds * 6) : 1;
        renderer.camera.x += (place.x - renderer.camera.x) * share;
        renderer.camera.y += (place.y - 6 - renderer.camera.y) * share;
      }
    }
    renderer.camera = limitCamera(renderer.camera, screen, map);
  }

  private jumpToZoom(): void {
    if (!this.zooming || !this.renderer) return;
    const { zoom, x, y } = this.zooming;
    this.renderer.camera = zoomAt(this.renderer.camera, this.renderer.screen, x, y, zoom);
    this.zooming = undefined;
  }

  private listen(): void {
    const { host } = this;
    const options = { signal: this.end.signal };
    const place = (event: MouseEvent) => {
      const { left, top } = host.getBoundingClientRect();
      return { x: event.clientX - left, y: event.clientY - top };
    };

    host.addEventListener(
      'pointerdown',
      (event) => {
        // With a brush, the other buttons of a mouse move the map.
        if (event.button !== 0 && !this.tool) return;
        const first = this.pointers.size === 0;
        this.travelled = first ? 0 : CLICK_SLOP;
        host.setPointerCapture(event.pointerId);
        const at = place(event);
        this.pointers.set(event.pointerId, { ...at, pan: event.button !== 0 });
        this.zooming = undefined;
        this.gliding = undefined;
        if (!first) {
          // A second finger: this is a pinch, not a line.
          this.endLine();
          return;
        }
        if (!this.tool || event.button !== 0 || !this.renderer) return;
        if (this.state.cursor) this.update({ cursor: null });
        const start = this.renderer.cellAt(at.x, at.y);
        this.showBrush(start);
        // A finger may still turn out to be the first of two.
        if (event.pointerType !== 'touch') this.paintTo(start);
      },
      options,
    );
    host.addEventListener(
      'pointermove',
      (event) => {
        if (!this.renderer) return;
        const to = place(event);
        const from = this.pointers.get(event.pointerId);
        if (!from) {
          if (!this.tool || event.pointerType === 'touch') return;
          if (this.state.cursor) this.update({ cursor: null });
          this.showBrush(this.renderer.cellAt(to.x, to.y));
          return;
        }
        this.pointers.set(event.pointerId, { ...to, pan: from.pan });
        this.travelled += Math.hypot(to.x - from.x, to.y - from.y);
        const painting = this.tool && !from.pan && this.pointers.size === 1;
        if (painting && this.line) {
          const at = this.renderer.cellAt(to.x, to.y);
          this.showBrush(at);
          this.paintTo(at);
          return;
        }
        if (this.travelled < CLICK_SLOP) return;
        if (painting) {
          if (!this.pinched) this.paintTo(this.renderer.cellAt(to.x, to.y));
          return;
        }
        const [other] = [...this.pointers].filter(([id]) => id !== event.pointerId);
        if (other) {
          this.pinched = true;
          this.pinch(this.renderer, other[1], from, to);
        } else this.drag(this.renderer, from, to);
      },
      options,
    );
    host.addEventListener(
      'pointerup',
      (event) => {
        const point = this.pointers.get(event.pointerId);
        this.pointers.delete(event.pointerId);
        const { pinched } = this;
        if (this.pointers.size === 0) this.pinched = false;
        if (this.tool) {
          const tapped = point && !point.pan && !pinched && this.travelled < CLICK_SLOP;
          if (tapped && !this.line && this.renderer) {
            this.paintTo(this.renderer.cellAt(point.x, point.y));
          }
          this.endLine();
          if (event.pointerType === 'touch') this.hideBrush();
          return;
        }
        if (!point || this.travelled >= CLICK_SLOP || !this.renderer) return;
        this.choose(this.renderer.pick(point.x, point.y, this.time));
      },
      options,
    );
    host.addEventListener(
      'pointerleave',
      () => {
        if (this.pointers.size === 0 && !this.state.cursor) this.hideBrush();
      },
      options,
    );
    host.addEventListener(
      'contextmenu',
      (event) => {
        if (this.tool) event.preventDefault();
      },
      options,
    );
    host.addEventListener(
      'pointercancel',
      (event) => {
        this.pointers.delete(event.pointerId);
        if (this.pointers.size === 0) this.pinched = false;
        this.endLine();
      },
      options,
    );
    host.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        if (!this.renderer) return;
        const { x, y } = place(event);
        // Some mice count in lines instead of pixels.
        const delta = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : 1);
        if (event.ctrlKey) {
          // Two fingers on a touchpad.
          this.zooming = undefined;
          this.zoomTo(this.renderer, x, y, Math.exp(-delta * 0.01));
          return;
        }
        this.wheel += delta;
        if (Math.abs(this.wheel) < WHEEL_STEP) return;
        this.zoom(this.wheel < 0 ? 1 : -1, x, y);
        this.wheel = 0;
      },
      { ...options, passive: false },
    );
    host.addEventListener(
      'keydown',
      (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (this.tool && event.key === 'Enter') {
          event.preventDefault();
          if (event.repeat) return;
          this.endLine();
          const at = this.state.cursor?.at;
          if (at === undefined) this.moveBrush(0, 0, false);
          else this.paintTo(at);
          this.endLine();
          return;
        }
        if (!event.key.startsWith('Arrow')) return;
        event.preventDefault();
        if (this.tool) {
          const [dx, dy] = STEPS[event.key] ?? [0, 0];
          this.moveBrush(dx, dy, event.shiftKey);
          return;
        }
        this.held.add(event.key);
        if (this.state.tracking) this.setTracking(false);
      },
      options,
    );
    host.addEventListener(
      'keyup',
      (event) => {
        this.held.delete(event.key);
        if (event.key === 'Shift') this.endLine();
      },
      options,
    );
    host.addEventListener(
      'blur',
      () => {
        this.held.clear();
        this.endLine();
        if (this.state.cursor) this.hideBrush();
      },
      options,
    );
  }

  private drag(renderer: Renderer, from: { x: number; y: number }, to: typeof from): void {
    if (this.state.tracking) this.setTracking(false);
    renderer.camera.x -= (to.x - from.x) / renderer.camera.zoom;
    renderer.camera.y -= (to.y - from.y) / renderer.camera.zoom;
  }

  /** Two fingers: what is under them stays there. */
  private pinch(
    renderer: Renderer,
    still: { x: number; y: number },
    from: typeof still,
    to: typeof still,
  ): void {
    const distance = (point: typeof still) =>
      Math.max(20, Math.hypot(point.x - still.x, point.y - still.y));
    this.zoomTo(
      renderer,
      (still.x + to.x) / 2,
      (still.y + to.y) / 2,
      distance(to) / distance(from),
    );
    if (this.state.tracking) return;
    renderer.camera.x -= (to.x - from.x) / 2 / renderer.camera.zoom;
    renderer.camera.y -= (to.y - from.y) / 2 / renderer.camera.zoom;
  }

  private zoomTo(renderer: Renderer, x: number, y: number, factor: number): void {
    const { camera, screen, map } = renderer;
    const zoom = Math.min(MAX_ZOOM, Math.max(minZoom(screen, map), camera.zoom * factor));
    renderer.camera = zoomAt(camera, screen, x, y, zoom);
  }
}
