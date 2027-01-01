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
    animals: {
      rabbit: 90,
      squirrel: 24,
      deer: 24,
      boar: 12,
      fox: 8,
      wolf: 6,
      bear: 4,
      songbird: 14,
      hawk: 4,
      owl: 4,
      fish: 16,
      duck: 10,
      frog: 12,
    },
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
    animals: {
      rabbit: 80,
      squirrel: 40,
      deer: 30,
      boar: 14,
      fox: 8,
      wolf: 6,
      bear: 5,
      songbird: 18,
      hawk: 4,
      owl: 5,
      fish: 12,
      duck: 8,
      frog: 10,
    },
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
    animals: {
      rabbit: 120,
      squirrel: 34,
      deer: 36,
      boar: 16,
      fox: 12,
      wolf: 6,
      bear: 5,
      songbird: 18,
      hawk: 5,
      owl: 5,
      fish: 24,
      duck: 14,
      frog: 14,
    },
  },
  valley: {
    size: 'wide',
    map: 33,
    landscape: {
      // A chain of lakes from one corner to the other.
      ovals: [
        [70, 170, 95, 100],
        [215, 300, 80, 75],
        [350, 400, 75, 95],
        [500, 520, 85, 70],
        [655, 590, 70, 100],
        [800, 730, 85, 80],
        [950, 860, 90, 110],
        [760, 170, 50, 70],
        [220, 820, 55, 75],
      ],
      wood: 115,
      trees: [240, 14],
      bushes: [80, 16],
      rocks: 7,
    },
    animals: {
      rabbit: 230,
      squirrel: 70,
      deer: 70,
      boar: 32,
      fox: 20,
      wolf: 12,
      bear: 9,
      songbird: 30,
      hawk: 8,
      owl: 8,
      fish: 30,
      duck: 18,
      frog: 16,
    },
  },
  wilderness: {
    size: 'giant',
    map: 58,
    landscape: {
      ovals: [
        [130, 200, 80, 90],
        [330, 130, 40, 55],
        [470, 340, 90, 80],
        [720, 180, 60, 85],
        [900, 330, 55, 70],
        [180, 560, 50, 75],
        [330, 790, 85, 85],
        [580, 660, 45, 60],
        [770, 640, 75, 95],
        [930, 860, 50, 80],
        [610, 900, 50, 55],
        [60, 900, 45, 65],
      ],
      wood: 125,
      trees: [250, 16],
      bushes: [85, 18],
      rocks: 8,
    },
    animals: {
      rabbit: 380,
      squirrel: 120,
      deer: 115,
      boar: 52,
      fox: 34,
      wolf: 20,
      bear: 15,
      songbird: 48,
      hawk: 12,
      owl: 12,
      fish: 50,
      duck: 30,
      frog: 24,
    },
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
    animals: {
      rabbit: 0,
      squirrel: 0,
      deer: 0,
      boar: 0,
      fox: 0,
      wolf: 0,
      bear: 0,
      songbird: 0,
      hawk: 0,
      owl: 0,
      fish: 0,
      duck: 0,
      frog: 0,
    },
  },
  /*
   * Up to version 2.0.0, new worlds began on the maps above. These have room to breathe.
   */
  lakes: {
    size: 'broad',
    map: 7,
    landscape: {
      ovals: [
        [300, 420, 130, 180],
        [390, 640, 85, 125],
        [780, 700, 85, 115],
        [680, 190, 45, 65],
        [110, 840, 40, 65],
      ],
      wood: 100,
      trees: [220, 12],
      bushes: [70, 14],
      rocks: 6,
    },
    animals: {
      rabbit: 136,
      squirrel: 36,
      deer: 38,
      boar: 18,
      fox: 14,
      wolf: 10,
      bear: 7,
      songbird: 22,
      hawk: 7,
      owl: 7,
      fish: 26,
      duck: 16,
      frog: 18,
    },
  },
  dale: {
    size: 'broad',
    map: 33,
    landscape: {
      // A chain of lakes from one corner to the other.
      ovals: [
        [70, 170, 95, 100],
        [215, 300, 80, 75],
        [350, 400, 75, 95],
        [500, 520, 85, 70],
        [655, 590, 70, 100],
        [800, 730, 85, 80],
        [950, 860, 90, 110],
        [760, 170, 50, 70],
        [220, 820, 55, 75],
      ],
      wood: 115,
      trees: [240, 14],
      bushes: [80, 16],
      rocks: 7,
    },
    animals: {
      rabbit: 120,
      squirrel: 38,
      deer: 38,
      boar: 18,
      fox: 13,
      wolf: 9,
      bear: 7,
      songbird: 20,
      hawk: 7,
      owl: 7,
      fish: 24,
      duck: 16,
      frog: 15,
    },
  },
  woods: {
    size: 'vast',
    map: 21,
    landscape: {
      ovals: [
        [120, 200, 40, 60],
        [330, 330, 45, 65],
        [560, 470, 50, 75],
        [830, 180, 42, 62],
        [270, 760, 48, 62],
        [900, 560, 36, 60],
        [690, 820, 45, 60],
        [500, 130, 32, 48],
        [60, 560, 30, 48],
      ],
      wood: 145,
      trees: [270, 40],
      bushes: [90, 30],
      rocks: 5,
    },
    animals: {
      rabbit: 190,
      squirrel: 92,
      deer: 70,
      boar: 32,
      fox: 20,
      wolf: 14,
      bear: 12,
      songbird: 42,
      hawk: 10,
      owl: 12,
      fish: 28,
      duck: 18,
      frog: 24,
    },
  },
  isles: {
    size: 'vast',
    map: 4,
    landscape: {
      islands: true,
      ovals: [
        [170, 260, 140, 180],
        [430, 200, 115, 135],
        [740, 260, 180, 180],
        [300, 650, 160, 180],
        [600, 650, 135, 155],
        [870, 700, 110, 190],
        [90, 830, 70, 110],
        [480, 920, 90, 65],
      ],
      wood: 95,
      trees: [200, 14],
      bushes: [70, 14],
      rocks: 8,
    },
    animals: {
      rabbit: 210,
      squirrel: 60,
      deer: 64,
      boar: 28,
      fox: 22,
      wolf: 14,
      bear: 10,
      songbird: 32,
      hawk: 10,
      owl: 10,
      fish: 42,
      duck: 24,
      frog: 26,
    },
  },
  wilds: {
    size: 'vast',
    map: 58,
    landscape: {
      ovals: [
        [130, 200, 80, 90],
        [330, 130, 40, 55],
        [470, 340, 90, 80],
        [720, 180, 60, 85],
        [900, 330, 55, 70],
        [180, 560, 50, 75],
        [330, 790, 85, 85],
        [580, 660, 45, 60],
        [770, 640, 75, 95],
        [930, 860, 50, 80],
        [610, 900, 50, 55],
        [60, 900, 45, 65],
      ],
      wood: 125,
      trees: [250, 16],
      bushes: [85, 18],
      rocks: 8,
    },
    animals: {
      rabbit: 220,
      squirrel: 72,
      deer: 70,
      boar: 32,
      fox: 22,
      wolf: 14,
      bear: 10,
      songbird: 30,
      hawk: 8,
      owl: 8,
      fish: 30,
      duck: 18,
      frog: 16,
    },
  },
  /** Animals arrive one species after the other. */
  plain: {
    size: 'broad',
    map: 12,
    landscape: {
      ovals: [
        [520, 500, 50, 75],
        [190, 250, 28, 44],
        [820, 770, 32, 48],
      ],
      wood: 0,
      trees: [0, 0],
      bushes: [0, 0],
      rocks: 0,
    },
    animals: {
      rabbit: 0,
      squirrel: 0,
      deer: 0,
      boar: 0,
      fox: 0,
      wolf: 0,
      bear: 0,
      songbird: 0,
      hawk: 0,
      owl: 0,
      fish: 0,
      duck: 0,
      frog: 0,
    },
  },
} as const satisfies Record<string, WorldPlan>;

export type WorldId = keyof typeof WORLDS;
/** All of them, because old links only have their names. */
export const WORLD_IDS = Object.keys(WORLDS) as WorldId[];
/** Where a new world can begin. */
export const NEW_WORLDS = [
  'lakes',
  'dale',
  'woods',
  'isles',
  'wilds',
  'plain',
] as const satisfies readonly WorldId[];
export type NewWorldId = (typeof NEW_WORLDS)[number];
export const isWorldId = (text: string): text is WorldId =>
  (WORLD_IDS as readonly string[]).includes(text);

const painted = new Map<WorldId, Uint8Array>();
/**
 * The map of a ready-made world, always as a new copy. Links only have its name, so a map that was
 * released never changes. A better one needs another name.
 */
export function readyTerrain(id: WorldId): Uint8Array {
  const { size, map, landscape }: WorldPlan = WORLDS[id];
  const terrain = painted.get(id) ?? paintMap(size, map, landscape);
  painted.set(id, terrain);
  return terrain.slice();
}

/** The ready-made world that has exactly this map. */
export function findWorld(size: WorldSize, terrain: Uint8Array): WorldId | undefined {
  return WORLD_IDS.filter((id) => WORLDS[id].size === size).find((id) =>
    readyTerrain(id).every((kind, at) => kind === terrain[at]),
  );
}

/** A ready-made world. The map is always the same, but every seed is another story. */
export function readyWorld(id: WorldId, seed: number): WorldSetup {
  const { size, animals }: WorldPlan = WORLDS[id];
  return {
    seed,
    size,
    settings: DEFAULT_SETTINGS,
    terrain: readyTerrain(id),
    animals: { ...animals },
  };
}
