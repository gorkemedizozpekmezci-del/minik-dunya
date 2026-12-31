import { cell } from './cells.ts';
import { isFirm, type Ground } from './ice.ts';
import { Draw, draw } from './random.ts';
import { TRAITS, type Species } from './species.ts';
import { Terrain, isNearTree, isWalkable, visitAround } from './terrain.ts';
import type { Animal, World } from './world.ts';

type Map = Pick<World, 'terrain' | 'width' | 'height'>;

/** In percent, how much of the water along the shore has reeds. */
const REEDS = 45;

/**
 * Whether an animal can be at a place. This is the only rule about it, for steps, brushes, arrivals
 * and saved worlds. Only those who live on land depend on ice and floods: fish swim below the ice,
 * ducks and frogs can be on it as well as in the water that it was, and birds do not care.
 */
export function canBe(ground: Ground, species: Species, at: number): boolean {
  const kind = cell(ground.terrain, at);
  switch (TRAITS[species].lives) {
    case 'land':
      return isFirm(ground, at);
    case 'water':
      return kind === Terrain.water;
    case 'shore':
      return kind === Terrain.water || isWalkable(kind);
    case 'air':
      return true;
  }
}

/** Whether reeds grow in a cell: in some of the water next to land. Always the same ones. */
export function isReed(map: Map, at: number): boolean {
  if (map.terrain[at] !== Terrain.water || draw(11, at, Draw.reeds, 100) >= REEDS) return false;
  return isBesideLand(map, at);
}

/** Whether a bear can reach a place from the shore. */
export function isNearLand(map: Map, at: number): boolean {
  let near = isBesideLand(map, at);
  visitAround(map, at, (to) => {
    near ||= isBesideLand(map, to);
  });
  return near;
}

function isBesideLand(map: Map, at: number): boolean {
  let beside = false;
  visitAround(map, at, (to) => {
    beside ||= isWalkable(cell(map.terrain, to));
  });
  return beside;
}

/** Whether an animal cannot be caught at a place. Every kind of prey has a refuge of its own. */
export function isSafe(world: World, { species }: Animal, at: number, hunter: Species): boolean {
  const kind = cell(world.terrain, at);
  const frozen = cell(world.ice, at) > 0;
  const fromAir = TRAITS[hunter].lives === 'air';
  switch (species) {
    case 'squirrel':
      return isNearTree(world, at);
    case 'rabbit':
      return fromAir && kind === Terrain.bush;
    case 'songbird':
      return kind === Terrain.tree || kind === Terrain.bush;
    case 'fish':
      return frozen || isReed(world, at);
    case 'duck':
    case 'frog':
      return (kind === Terrain.water && !frozen) || cell(world.flood, at) > 0;
    default:
      return false;
  }
}

/** Where a species likes to be when nothing else matters. */
export function likes(world: World, species: Species, at: number): boolean {
  const { climbs, lives } = TRAITS[species];
  if (climbs) return isNearTree(world, at);
  if (lives === 'air') return world.terrain[at] === Terrain.tree;
  // Close to the water, or in it.
  return lives !== 'shore' || cell(world.waterDistance, at) <= 2;
}
