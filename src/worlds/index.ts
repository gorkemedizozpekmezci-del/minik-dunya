import {
  DEFAULT_SETTINGS,
  Draw,
  Terrain,
  WORLD_SIZES,
  createTerrain,
  draw,
  type Species,
  type WorldSetup,
  type WorldSize,
} from '../sim/index.ts';

const NOISE = 256;

/** Smooth hills between 0 and 255. The same in every browser: whole numbers only. */
function hill(seed: number, x: number, y: number, spread: number): number {
  const [left, top] = [Math.trunc(x / spread), Math.trunc(y / spread)];
  const corner = (dx: number, dy: number) =>
    draw(seed, (top + dy) * 1000 + left + dx, Draw.map, NOISE);
  const [u, v] = [x - left * spread, y - top * spread];
  const upper = corner(0, 0) * (spread - u) + corner(1, 0) * u;
  const lower = corner(0, 1) * (spread - u) + corner(1, 1) * u;
  return Math.trunc((upper * (spread - v) + lower * v) / (spread * spread));
}

/** Its middle and its radii, in thousandths of the map. */
type Oval = readonly [x: number, y: number, rx: number, ry: number];

interface Landscape {
  /** Water in a meadow, or meadows in the water. */
  ovals: readonly Oval[];
  islands?: boolean;
  /** The higher, the more of the map is wood, from 0 to 255. */
  wood: number;
  /** Trees and bushes out of 1000 cells: in the woods, and elsewhere. */
  trees: readonly [number, number];
  bushes: readonly [number, number];
  rocks: number;
}

function paintMap(size: WorldSize, seed: number, landscape: Landscape): Uint8Array {
  const { width, height } = WORLD_SIZES[size];
  const { ovals, islands = false, wood, trees, bushes, rocks } = landscape;
  /** How far it is from the middle of the closest oval. 100 is its edge. */
  const distanceAt = (x: number, y: number) =>
    Math.min(
      ...ovals.map(([cx, cy, rx, ry]) => {
        const dx = Math.trunc((((x * 1000) / width - cx) * 100) / rx);
        const dy = Math.trunc((((y * 1000) / height - cy) * 100) / ry);
        return Math.trunc((dx * dx + dy * dy) / 100);
      }),
    );
  return createTerrain(size, (x, y) => {
    const distance = distanceAt(x, y);
    const bays = Math.trunc(((hill(seed, x, y, 7) + hill(seed + 3, x, y, 4) - 255) * 2) / 5);
    // A beach is wide in some places and missing in others.
    const beach = Math.trunc(hill(seed + 4, x, y, 6) / 3);
    if (islands) {
      if (distance + bays > 100) return Terrain.water;
      if (distance + bays > 90 - Math.trunc(beach / 2)) return Terrain.sand;
    } else {
      if (distance + bays < 100) return Terrain.water;
      if (distance + bays < 125 + beach && distance < 260) return Terrain.sand;
    }
    const inWood = hill(seed + 2, x, y, 12) > 255 - wood;
    const chance = draw(seed + 1, y * width + x, Draw.map, 1000);
    const tree = trees[inWood ? 0 : 1];
    if (chance < tree) return Terrain.tree;
    if (chance < tree + bushes[inWood ? 0 : 1]) return Terrain.bush;
    return chance >= 1000 - rocks ? Terrain.rock : Terrain.meadow;
  });
}

interface WorldPlan {
  size: WorldSize;
  /** The seed of the map. The animals get another one for every new world. */
  map: number;
  landscape: Landscape;
  animals: Record<Species, number>;
}

const WORLDS = {
  lakeside: {
    size: 'medium',
    map: 7,
    landscape: {
      ovals: [
        [330, 430, 145, 190],
        [420, 640, 90, 130],
        [790, 730, 80, 115],
      ],
      wood: 100,
      trees: [220, 12],
      bushes: [70, 14],
      rocks: 6,
    },
    animals: { rabbit: 90, deer: 24, fox: 8, wolf: 6 },
  },
  forest: {
    size: 'medium',
    map: 21,
    landscape: {
      ovals: [
        [180, 250, 60, 90],
        [560, 480, 70, 100],
        [850, 200, 55, 85],
        [300, 820, 70, 80],
        [880, 800, 50, 90],
      ],
      wood: 145,
      trees: [270, 40],
      bushes: [90, 30],
      rocks: 5,
    },
    animals: { rabbit: 80, deer: 30, fox: 8, wolf: 6 },
  },
  islands: {
    size: 'large',
    map: 4,
    landscape: {
      islands: true,
      ovals: [
        [240, 380, 190, 270],
        [690, 290, 240, 220],
        [500, 780, 250, 170],
        [880, 760, 100, 150],
      ],
      wood: 95,
      trees: [200, 14],
      bushes: [70, 14],
      rocks: 8,
    },
    animals: { rabbit: 120, deer: 36, fox: 12, wolf: 6 },
  },
  /** Animals arrive one species after the other. */
  empty: {
    size: 'medium',
    map: 12,
    landscape: {
      ovals: [[520, 500, 60, 90]],
      wood: 0,
      trees: [0, 0],
      bushes: [0, 0],
      rocks: 0,
    },
    animals: { rabbit: 0, deer: 0, fox: 0, wolf: 0 },
  },
} as const satisfies Record<string, WorldPlan>;

export type WorldId = keyof typeof WORLDS;
export const WORLD_IDS = Object.keys(WORLDS) as WorldId[];

/** A ready-made world. The map is always the same, but every seed is another story. */
export function readyWorld(id: WorldId, seed: number): WorldSetup {
  const { size, map, landscape, animals }: WorldPlan = WORLDS[id];
  return {
    seed,
    size,
    settings: DEFAULT_SETTINGS,
    terrain: paintMap(size, map, landscape),
    animals: { ...animals },
  };
}
