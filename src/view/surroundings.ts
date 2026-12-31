import {
  Terrain,
  daylightAt,
  type Activity,
  type DisasterKind,
  type Species,
  type Weather,
} from '../sim/index.ts';
import {
  animalCount,
  frameDisaster,
  frameTick,
  frameWeather,
  frameWind,
  readAnimal,
  type AnimalView,
} from '../live/frame.ts';
import { CELL, type Camera, type Size } from './camera.ts';

/** Where something is, seen from the middle of the screen. */
export interface Place {
  /** From -1 for the left edge to 1 for the right one. More if it is not on the screen. */
  side: number;
  /** 0 is in the middle, and about 1 at the edges. */
  distance: number;
}

/** How much of the screen something covers, from 0 to 1, and at which side most of it is. */
export interface Cover {
  share: number;
  side: number;
}

/** What is around the one who looks at the map. The sounds are made from it. */
export interface Surroundings {
  tick: number;
  /** From 1 for close to the ground to 0 for high above it. */
  near: number;
  /** Water that is not frozen, with floods. */
  water: Cover;
  trees: Cover;
  meadow: Cover;
  /** Here, `share` is the number of burning cells. */
  fire: Cover;
  weather: Weather;
  /** From 0 to 3. */
  wind: number;
  /** From 0 for the day to 1 for the night. */
  dark: number;
  disaster: (Place & { kind: DisasterKind }) | null;
  /** The last lightning, and when it was. */
  lightning: (Place & { tick: number }) | null;
  /** Of each species on the screen that is awake, the one that is closest to the middle. */
  animals: ReadonlyMap<Species, Place>;
}

export interface Land {
  map: Size;
  terrain: Uint8Array;
  isOpenWater: (at: number) => boolean;
  isFlooded: (at: number) => boolean;
  /** The burning cells. */
  fires: Iterable<Iterable<number>>;
}

/** Cells from one side of the screen to the other: this is close to the ground, and this is far. */
const [CLOSE, FAR] = [24, 110];
/** About so many cells are looked at. The others are like their neighbors. */
const SAMPLES = 1500;
/** Those who sleep or hide make no sound. */
const SILENT: ReadonlySet<Activity> = new Set(['rest', 'hibernate', 'hide', 'blown']);

class Counter {
  private count = 0;
  private sides = 0;

  add(side: number): void {
    this.count++;
    this.sides += side;
  }

  cover(all = 1): Cover {
    if (this.count === 0) return { share: 0, side: 0 };
    return { share: this.count / all, side: this.sides / this.count };
  }
}

/** Finds out what is on the screen. `probe` is used to read the animals. */
export function lookAround(
  land: Land,
  frame: Int32Array,
  camera: Camera,
  screen: Size,
  alwaysDay: boolean,
  probe: AnimalView,
): Surroundings {
  const { map, terrain } = land;
  const side = CELL * camera.zoom;
  const [wide, high] = [screen.width / side / 2, screen.height / side / 2];
  const [x, y] = [camera.x / CELL, camera.y / CELL];
  const placeOf = (at: number): Place => {
    const across = ((at % map.width) + 0.5 - x) / wide;
    const down = (Math.floor(at / map.width) + 0.5 - y) / high;
    return { side: across, distance: Math.hypot(across, down) };
  };
  const isSeen = (at: number) =>
    Math.abs((at % map.width) + 0.5 - x) <= wide &&
    Math.abs(Math.floor(at / map.width) + 0.5 - y) <= high;

  const [water, trees, meadow, fire] = [new Counter(), new Counter(), new Counter(), new Counter()];
  const [left, right] = [Math.max(0, Math.floor(x - wide)), Math.min(map.width, x + wide)];
  const [top, bottom] = [Math.max(0, Math.floor(y - high)), Math.min(map.height, y + high)];
  const step = Math.max(1, Math.floor(Math.sqrt(((right - left) * (bottom - top)) / SAMPLES)));
  let all = 0;
  for (let row = top; row < bottom; row += step) {
    for (let column = left; column < right; column += step) {
      const at = row * map.width + column;
      const across = (column + 0.5 - x) / wide;
      all++;
      if (land.isOpenWater(at) || land.isFlooded(at)) water.add(across);
      else if (terrain[at] === Terrain.tree) trees.add(across);
      else if (terrain[at] === Terrain.meadow) meadow.add(across);
    }
  }
  for (const row of land.fires) {
    for (const at of row) if (isSeen(at)) fire.add(((at % map.width) + 0.5 - x) / wide);
  }

  const animals = new Map<Species, Place>();
  for (let index = 0; index < animalCount(frame); index++) {
    const { at, species, activity } = readAnimal(frame, index, probe);
    if (SILENT.has(activity) || !isSeen(at)) continue;
    const place = placeOf(at);
    if (place.distance < (animals.get(species)?.distance ?? Infinity)) animals.set(species, place);
  }

  const tick = frameTick(frame);
  const disaster = frameDisaster(frame);
  /** Only these two are at a place. The others are everywhere. */
  const placed = disaster?.kind === 'tornado' || disaster?.kind === 'quake';
  return {
    tick,
    near: Math.min(1, Math.max(0, (FAR - wide * 2) / (FAR - CLOSE))),
    water: water.cover(all),
    trees: trees.cover(all),
    meadow: meadow.cover(all),
    fire: fire.cover(),
    weather: frameWeather(frame),
    wind: frameWind(frame).strength,
    dark: alwaysDay ? 0 : 1 - daylightAt(tick) / 100,
    disaster: disaster && {
      kind: disaster.kind,
      ...(placed ? placeOf(disaster.at) : { side: 0, distance: 0 }),
    },
    lightning:
      disaster && disaster.struck >= 0
        ? { tick: disaster.struck, ...placeOf(disaster.mark) }
        : null,
    animals,
  };
}
