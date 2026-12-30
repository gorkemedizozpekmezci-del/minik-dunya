import { cell } from './cells.ts';
import { MAX_ANIMALS } from './limits.ts';
import { ignite, putOut, setWeather, watchFire } from './nature.ts';
import { Draw, draw, tickKey } from './random.ts';
import { limitSettings, type Settings } from './settings.ts';
import { SPECIES, TRAITS, type Species } from './species.ts';
import { Terrain, findWaterDistance, isFertile, isWalkable } from './terrain.ts';
import {
  addAnimal,
  createWorld,
  removeAnimal,
  returnAnimal,
  type Animal,
  type Weather,
  type World,
  type WorldSetup,
} from './world.ts';

/** What a brush leaves on the ground. */
export const GROUND_BRUSHES = ['meadow', 'bush', 'tree', 'water', 'sand', 'rock'] as const;
export type GroundBrush = (typeof GROUND_BRUSHES)[number];
export type Brush = GroundBrush | Species | 'remove' | 'fire';

/** How many cells a brush reaches around its middle. */
export const BRUSH_SIZES = [0, 1, 3] as const;
export type BrushSize = (typeof BRUSH_SIZES)[number];

/**
 * All that a user can do to a world. It happens between two ticks, and only depends on the world.
 * So the same actions after the same ticks always lead to the same world.
 */
export type Action =
  | {
      kind: 'brush';
      brush: Brush;
      size: BrushSize;
      /** The same number until the brush is lifted. All of it is undone together. */
      stroke: number;
      /** The middle of the brush, for each cell that it went over. */
      places: readonly number[];
    }
  | { kind: 'weather'; weather: Weather }
  | { kind: 'settings'; settings: Settings }
  | { kind: 'undo' };

export interface Intervention {
  /** The last tick before it. */
  tick: number;
  action: Action;
}

/** So many strokes can be undone. */
export const MAX_UNDO = 50;
/** A log that is longer than this is given up, so that it cannot fill the memory. */
export const MAX_INTERVENTIONS = 50_000;

/** What new ground starts with. */
const NEW_PLANTS = 60;
/** Large brushes leave gaps between trees and bushes, in percent. */
const PLANTED = { tree: 34, bush: 30 } as const;

/** What a stroke has changed. */
export interface Stroke {
  id: number;
  /** The ground and the plants of each cell before it. */
  cells: Map<number, { kind: number; plants: number }>;
  placed: number[];
  removed: Animal[];
  fire: boolean;
}

export function applyAction(world: World, action: Action): void {
  world.events = [];
  if (world.interventions && world.interventions.length < MAX_INTERVENTIONS) {
    world.interventions.push({ tick: world.tick, action });
  } else world.interventions = null;
  if (action.kind === 'weather') setWeather(world, action.weather);
  else if (action.kind === 'settings') world.settings = limitSettings(action.settings);
  else if (action.kind === 'undo') undo(world);
  else useBrush(world, action);
}

/** Lets a world go the same way again. */
export function replay(
  setup: WorldSetup,
  interventions: readonly Intervention[],
  tick: number,
  step: (world: World) => void,
): World {
  const world = createWorld(setup);
  let next = 0;
  for (;;) {
    for (; interventions[next]?.tick === world.tick; next++) {
      applyAction(world, (interventions[next] as Intervention).action);
    }
    if (world.tick >= tick) return world;
    step(world);
  }
}

/** The cells below a round brush, in the order of the map. */
export function brushCells(
  { width, height }: { width: number; height: number },
  at: number,
  size: BrushSize,
): number[] {
  const x = at % width;
  const y = Math.trunc(at / width);
  const cells: number[] = [];
  for (let dy = -size; dy <= size; dy++) {
    for (let dx = -size; dx <= size; dx++) {
      if (dx * dx + dy * dy > size * (size + 1)) continue;
      if (x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height) continue;
      cells.push((y + dy) * width + x + dx);
    }
  }
  return cells;
}

const isSpecies = (brush: Brush): brush is Species =>
  (SPECIES as readonly string[]).includes(brush);

function useBrush(world: World, action: Action & { kind: 'brush' }): void {
  const { brush, size, places } = action;
  const last = world.strokes.at(-1);
  const continued = last?.id === action.stroke;
  const stroke: Stroke = continued
    ? last
    : { id: action.stroke, cells: new Map(), placed: [], removed: [], fire: false };
  // Nothing outside of the map, whoever sent it.
  const inside = places.filter((at) => Number.isInteger(at) && at >= 0 && at < world.fire.length);

  if (isSpecies(brush)) for (const at of inside) place(world, stroke, brush, at);
  else {
    const cells = new Set(inside.flatMap((at) => brushCells(world, at, size)));
    if (brush === 'fire') startFire(world, stroke, cells);
    else if (brush === 'remove') remove(world, stroke, cells);
    else paint(world, stroke, brush, cells, size > 0);
  }

  const { cells, placed, removed, fire } = stroke;
  if (continued || (cells.size === 0 && placed.length + removed.length === 0 && !fire)) return;
  world.strokes.push(stroke);
  if (world.strokes.length > MAX_UNDO) world.strokes.shift();
}

function place(world: World, stroke: Stroke, species: Species, at: number): void {
  if (world.animals.length >= MAX_ANIMALS || !isWalkable(cell(world.terrain, at))) return;
  const { adultAge, lifespan } = TRAITS[species];
  // Not all of the same age, or they would all grow old at once.
  const older = draw(
    tickKey(world.seed, world.tick),
    world.nextId,
    Draw.placedAge,
    Math.trunc(lifespan / 4),
  );
  const { id } = addAnimal(world, species, at, {
    age: adultAge + older,
    until: world.tick + 1,
  });
  stroke.placed.push(id);
}

function startFire(world: World, stroke: Stroke, cells: Iterable<number>): void {
  const key = tickKey(world.seed, world.tick);
  for (const at of cells) if (ignite(world, key, at)) stroke.fire = true;
  watchFire(world);
}

function remove(world: World, stroke: Stroke, cells: ReadonlySet<number>): void {
  for (const animal of world.animals) {
    if (!cells.has(animal.at)) continue;
    takeAway(world, animal);
    stroke.removed.push(animal);
  }
  world.animals = world.animals.filter(({ id }) => world.byId.has(id));
}

function takeAway(world: World, animal: Animal): void {
  removeAnimal(world, animal);
  world.events.push({ kind: 'removed', id: animal.id });
}

function paint(
  world: World,
  stroke: Stroke,
  brush: GroundBrush,
  cells: Iterable<number>,
  loose: boolean,
): void {
  const key = tickKey(world.seed, 0);
  changeGround(world, (change) => {
    for (const at of cells) {
      const before = { kind: cell(world.terrain, at), plants: cell(world.plants, at) };
      let kind: number = Terrain[brush];
      if (loose && (brush === 'tree' || brush === 'bush')) {
        // Always the same cells, so that a second stroke does not fill the gaps.
        const planted = draw(key, at, Draw.planting, 100) < PLANTED[brush];
        const open = before.kind === Terrain.meadow || before.kind === Terrain.bush;
        const grown = before.kind === Terrain.tree;
        if (!planted) kind = open || grown ? before.kind : Terrain.meadow;
      }
      if (kind === before.kind && cell(world.fire, at) === 0) continue;
      const plants = isFertile(before.kind) ? before.plants : NEW_PLANTS;
      if (!change(at, kind, isFertile(kind) ? plants : 0)) continue;
      if (!stroke.cells.has(at)) stroke.cells.set(at, before);
    }
  });
}

type Change = (at: number, kind: number, plants: number) => boolean;

/** Changes the ground of some cells. Animals there move over to the closest place to stand on. */
function changeGround(world: World, work: (change: Change) => void): void {
  const { terrain, plants, animals, width, height } = world;
  let room = terrain.reduce((count, kind) => count + (isWalkable(kind) ? 1 : 0), 0);
  work((at, kind, amount) => {
    const [before, after] = [isWalkable(cell(terrain, at)), isWalkable(kind)];
    // The last piece of land stays, as long as someone lives on it.
    if (before && !after && room === 1 && animals.length > 0) return false;
    room += Number(after) - Number(before);
    terrain[at] = kind;
    plants[at] = amount;
    putOut(world, at);
    return true;
  });
  world.waterDistance.set(findWaterDistance(terrain, width, height));
  for (const animal of animals) {
    if (!isWalkable(cell(terrain, animal.at))) moveAside(world, animal);
    else if (!isWalkable(cell(terrain, animal.from))) animal.from = animal.at;
  }
  watchFire(world);
}

function moveAside(world: World, animal: Animal): void {
  const { terrain, crowd, width, tick } = world;
  const [x, y] = [animal.at % width, Math.trunc(animal.at / width)];
  let refuge = animal.at;
  let nearest = Infinity;
  terrain.forEach((kind, to) => {
    if (!isWalkable(kind)) return;
    const [dx, dy] = [(to % width) - x, Math.trunc(to / width) - y];
    const distance = dx * dx + dy * dy;
    if (distance >= nearest) return;
    nearest = distance;
    refuge = to;
  });
  crowd[animal.at] = cell(crowd, animal.at) - 1;
  crowd[refuge] = cell(crowd, refuge) + 1;
  Object.assign(animal, {
    from: refuge,
    at: refuge,
    destination: refuge,
    since: tick,
    until: tick + 1,
    activity: 'idle',
  } satisfies Partial<Animal>);
}

/** Takes back the last stroke that still shows. Time does not go back. */
function undo(world: World): void {
  let done = false;
  while (!done) {
    const stroke = world.strokes.pop();
    if (!stroke) return;
    done = takeBack(world, stroke);
  }
}

function takeBack(world: World, { cells, placed, removed, fire }: Stroke): boolean {
  let done = false;
  if (cells.size > 0) {
    changeGround(world, (change) => {
      for (const [at, { kind, plants }] of cells) {
        if (cell(world.terrain, at) !== kind) done = change(at, kind, plants) || done;
      }
    });
  }
  for (const id of placed) {
    const animal = world.byId.get(id);
    if (!animal) continue;
    takeAway(world, animal);
    done = true;
  }
  world.animals = world.animals.filter(({ id }) => world.byId.has(id));
  for (const animal of removed) {
    if (world.animals.length >= MAX_ANIMALS) break;
    returnAnimal(world, animal);
    if (!isWalkable(cell(world.terrain, animal.at))) moveAside(world, animal);
    done = true;
  }
  if (fire && world.blaze) {
    // What is burnt grows again by itself.
    world.fire.forEach((_, at) => {
      putOut(world, at);
    });
    watchFire(world);
    done = true;
  }
  return done;
}
