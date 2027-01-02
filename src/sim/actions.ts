import { cell } from './cells.ts';
import { setWeather } from './climate.ts';
import { calmDisaster, startDisaster, stopDisaster } from './disasters.ts';
import { ignite, putOut, watchFire } from './fire.ts';
import { watchHeights } from './flood.ts';
import { canBe } from './habitat.ts';
import { mendIce, watchThaw, watchWater, wayAshore } from './ice.ts';
import { enter, leave } from './presence.ts';
import { Draw, draw, tickKey } from './random.ts';
import { limitSettings, type Settings } from './settings.ts';
import { SPECIES, TRAITS, type Habitat, type Species } from './species.ts';
import { Terrain, canGrow, isDry, isWalkable } from './terrain.ts';
import {
  addAnimal,
  createWorld,
  removeAnimal,
  returnAnimal,
  type Animal,
  type Disaster,
  type DisasterKind,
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
  /** Lets a disaster begin. The place only matters for some of them. */
  | { kind: 'disaster'; disaster: DisasterKind; at: number }
  /** Ends the disaster of now, whoever has called it. */
  | { kind: 'calm' }
  | { kind: 'undo' }
  | Mend;

/**
 * Takes back a stroke in a world that many look at. Those who came later do not know the strokes
 * before, so all that changes is listed. Only the keeper of such a world makes one, see `together`.
 */
export interface Mend {
  kind: 'mend';
  /** What the ground of some cells becomes again. */
  cells: readonly { at: number; kind: number; plants: number }[];
  /** The ids of animals that go, and the animals that come back. */
  taken: readonly number[];
  returned: readonly Readonly<Animal>[];
}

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
  /** A disaster, and the ground of each cell before and after it. */
  disaster: Disaster | null;
  land: Map<number, { kind: number; plants: number; after: number }>;
}

const makeStroke = (id: number): Stroke => ({
  id,
  cells: new Map(),
  placed: [],
  removed: [],
  fire: false,
  disaster: null,
  land: new Map(),
});
/** Disasters are not drawn, so no brush goes on with them. */
const NO_BRUSH = -1;

export function applyAction(world: World, action: Action): void {
  world.events = [];
  if (world.interventions && world.interventions.length < MAX_INTERVENTIONS) {
    world.interventions.push({ tick: world.tick, action });
  } else world.interventions = null;
  if (action.kind === 'weather') {
    // A storm can go on without rain, but there is no blizzard without snow.
    if (world.disaster?.kind === 'blizzard') calmDisaster(world);
    setWeather(world, action.weather);
    watchThaw(world);
  } else if (action.kind === 'settings') world.settings = limitSettings(action.settings);
  else if (action.kind === 'undo') undo(world);
  else if (action.kind === 'mend') mend(world, action);
  else if (action.kind === 'calm') calmDisaster(world);
  else if (action.kind === 'disaster') callDisaster(world, action.disaster, action.at);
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

const isInside = ({ terrain }: World, at: number): boolean =>
  Number.isInteger(at) && at >= 0 && at < terrain.length;

const isSpecies = (brush: Brush): brush is Species =>
  (SPECIES as readonly string[]).includes(brush);

function useBrush(world: World, action: Action & { kind: 'brush' }): void {
  const { brush, size, places } = action;
  const last = world.strokes.at(-1);
  const continued = last?.id === action.stroke;
  const stroke = continued ? last : makeStroke(action.stroke);
  // Nothing outside of the map, whoever sent it.
  const inside = places.filter((at) => isInside(world, at));

  if (isSpecies(brush)) for (const at of inside) place(world, stroke, brush, at);
  else {
    const cells = new Set(inside.flatMap((at) => brushCells(world, at, size)));
    if (brush === 'fire') startFire(world, stroke, cells);
    else if (brush === 'remove') remove(world, stroke, cells);
    else paint(world, stroke, brush, cells, size > 0);
  }

  const { cells, placed, removed, fire } = stroke;
  if (continued || (cells.size === 0 && placed.length + removed.length === 0 && !fire)) return;
  keepStroke(world, stroke);
}

function keepStroke({ strokes }: World, stroke: Stroke): void {
  strokes.push(stroke);
  if (strokes.length > MAX_UNDO) strokes.shift();
}

function callDisaster(world: World, kind: DisasterKind, at: number): void {
  if (!isInside(world, at)) return;
  const stroke = makeStroke(NO_BRUSH);
  stroke.disaster = startDisaster(world, kind, at);
  keepStroke(world, stroke);
}

function place(world: World, stroke: Stroke, species: Species, at: number): void {
  if (world.animals.length >= world.capacity || !canBe(world, species, at)) return;
  // Not on ice, which may melt at once.
  if (TRAITS[species].lives === 'land' && !isDry(world, at)) return;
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
        const wood = before.kind === Terrain.tree;
        if (!planted) kind = open || wood ? before.kind : Terrain.meadow;
      }
      if (kind === before.kind && cell(world.fire, at) === 0) continue;
      const grown = canGrow(before.kind) ? before.plants : NEW_PLANTS;
      // Whoever draws a tree wants to see one, not a seedling.
      const plants = brush === 'tree' ? Math.max(NEW_PLANTS, grown) : grown;
      if (!change(at, kind, canGrow(kind) ? plants : 0)) continue;
      if (!stroke.cells.has(at)) stroke.cells.set(at, before);
    }
  });
}

type Change = (at: number, kind: number, plants: number) => boolean;

/**
 * Changes the ground of some cells. Animals that cannot be there any more move over to the closest
 * place where they can.
 */
function changeGround(world: World, work: (change: Change) => void): void {
  const { terrain, plants, animals } = world;
  const isWater = (kind: number) => kind === Terrain.water;
  const livesHere = (...habitats: Habitat[]) =>
    SPECIES.some(
      (species) => world.counts[species] > 0 && habitats.includes(TRAITS[species].lives),
    );
  // The last piece of land stays as long as someone lives on it, and so does the last water.
  const kept = [
    { matches: isWalkable, isNow: (at: number) => isDry(world, at), needed: livesHere('land') },
    {
      matches: isWater,
      isNow: (at: number) => isWater(cell(terrain, at)),
      needed: livesHere('water', 'shore'),
    },
  ].map((ground) => ({ ...ground, left: terrain.filter((_, at) => ground.isNow(at)).length }));
  work((at, kind, amount) => {
    if (
      kept.some(
        ({ matches, isNow, left, needed }) => needed && left === 1 && isNow(at) && !matches(kind),
      )
    ) {
      return false;
    }
    for (const ground of kept) {
      ground.left += Number(ground.matches(kind)) - Number(ground.isNow(at));
    }
    terrain[at] = kind;
    plants[at] = amount;
    // A flood comes back if the new ground is as low.
    for (const cells of [world.dug, world.ice, world.flood, world.cracks]) cells[at] = 0;
    putOut(world, at);
    return true;
  });
  mendIce(world);
  watchWater(world);
  watchHeights(world);
  for (const animal of animals) {
    if (!isInPlace(world, animal)) moveAside(world, animal);
    else if (!canBe(world, animal.species, animal.from)) animal.from = animal.at;
  }
  watchFire(world);
}

/** Whether an animal can stay where it is, and does not have to stay there forever. */
const isInPlace = (world: World, { species, at }: Animal): boolean =>
  canBe(world, species, at) && (TRAITS[species].lives !== 'land' || wayAshore(world, at) !== null);

/** Never onto ice, where a land animal could be cut off. */
function moveAside(world: World, animal: Animal): void {
  const { terrain, width, tick } = world;
  const onLand = TRAITS[animal.species].lives === 'land';
  const [x, y] = [animal.at % width, Math.trunc(animal.at / width)];
  let refuge = animal.at;
  let nearest = Infinity;
  terrain.forEach((_, to) => {
    if (onLand ? !isDry(world, to) : !canBe(world, animal.species, to)) return;
    const [dx, dy] = [(to % width) - x, Math.trunc(to / width) - y];
    const distance = dx * dx + dy * dy;
    if (distance >= nearest) return;
    nearest = distance;
    refuge = to;
  });
  leave(world, animal);
  Object.assign(animal, {
    from: refuge,
    at: refuge,
    destination: refuge,
    since: tick,
    until: tick + 1,
    activity: 'idle',
  } satisfies Partial<Animal>);
  enter(world, animal);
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

function takeBack(world: World, stroke: Stroke): boolean {
  const { cells, placed, removed, fire } = stroke;
  let done = takeBackDisaster(world, stroke);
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
    if (world.animals.length >= world.capacity) break;
    returnAnimal(world, animal);
    if (!isInPlace(world, animal)) moveAside(world, animal);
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

/** Nothing of the action itself is changed, because it may be used again after going back in time. */
function mend(world: World, { cells, taken, returned }: Mend): void {
  const possible = cells.filter(
    ({ at, kind }) => isInside(world, at) && cell(world.terrain, at) !== kind,
  );
  if (possible.length > 0) {
    changeGround(world, (change) => {
      for (const { at, kind, plants } of possible) change(at, kind, canGrow(kind) ? plants : 0);
    });
  }
  for (const id of taken) {
    const animal = world.byId.get(id);
    if (animal) takeAway(world, animal);
  }
  for (const before of returned) {
    if (world.byId.size >= world.capacity) break;
    if (before.id >= world.nextId || world.byId.has(before.id) || !isInside(world, before.at)) {
      continue;
    }
    const animal = { ...before };
    returnAnimal(world, animal);
    if (!isInPlace(world, animal)) moveAside(world, animal);
    // By now, there may be no place left where it can live.
    if (!isInPlace(world, animal)) removeAnimal(world, animal);
  }
  world.animals = world.animals.filter((animal) => world.byId.get(animal.id) === animal);
}

/** Ends a disaster, and brings back the land that it has changed. The dead stay dead. */
function takeBackDisaster(world: World, { disaster, land }: Stroke): boolean {
  if (!disaster) return false;
  let done = false;
  if (world.disaster === disaster) {
    stopDisaster(world);
    done = true;
  }
  if (disaster.kind === 'quake' && world.cracks.some((depth) => depth > 0)) {
    world.cracks.fill(0);
    done = true;
  }
  if (land.size === 0) return done;
  changeGround(world, (change) => {
    for (const [at, { kind, plants, after }] of land) {
      // Something else has been drawn there, or has grown there, since then.
      if (after === kind || cell(world.terrain, at) !== after) continue;
      done = change(at, kind, plants) || done;
    }
  });
  return done;
}
