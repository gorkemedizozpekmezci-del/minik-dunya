import {
  SPECIES,
  TRAITS,
  Terrain,
  type Brush,
  type Species,
  type Stroke,
  type World,
} from '../sim/index.ts';
import {
  CALM_AFTER,
  FULL_FROM,
  LAND,
  MAX_ANIMALS_AT_ONCE,
  MAX_FIRES,
  MIN_OF_SPECIES,
} from './limits.ts';
import type { Refusal, Wish } from './protocol.ts';

/** How much of each kind of land there is. Trees that have burnt or fallen grow again. */
export interface Land {
  water: number;
  trees: number;
  barren: number;
}

export function measureLand({ terrain }: Pick<World, 'terrain'>): Land {
  const counts = new Uint32Array(256);
  for (const kind of terrain) counts[kind] = (counts[kind] as number) + 1;
  const count = (...kinds: number[]) =>
    kinds.reduce((sum, kind) => sum + (counts[kind] as number), 0);
  return {
    water: count(Terrain.water),
    trees: count(Terrain.tree, Terrain.burnt, Terrain.fallen),
    barren: count(Terrain.sand, Terrain.rock),
  };
}

/**
 * Whether the land is still in balance. Nature may have gone over a limit by itself, or a visitor before
 * it changed. Then everything is fine that does not make it worse.
 */
export function judgeLand(before: Land, after: Land, cells: number): Refusal | null {
  const percent = (amount: number) => (amount * 100) / cells;
  if (after.water > before.water && percent(after.water) > LAND.mostWater) return 'flooded';
  if (after.water < before.water && percent(after.water) < LAND.leastWater) return 'dry';
  if (after.trees < before.trees && percent(after.trees) < LAND.leastTrees) return 'cleared';
  if (after.barren > before.barren && percent(after.barren) > LAND.mostBarren) return 'barren';
  return null;
}

const isSpecies = (brush: Brush): brush is Species => brush in TRAITS;

/** What can be said about a stroke before it is drawn. */
export function judgeBrush(
  { animals, capacity, counts }: World,
  { brush, size, places }: Wish & { kind: 'brush' },
): Refusal | null {
  if (brush === 'fire') return size > 0 || places.length > MAX_FIRES ? 'large' : null;
  if (!isSpecies(brush)) return null;
  if (places.length > MAX_ANIMALS_AT_ONCE) return 'large';
  const room = Math.trunc((capacity * TRAITS[brush].share) / 100) - counts[brush];
  const isFull = (animals.length + places.length) * 100 > capacity * FULL_FROM;
  return isFull || places.length > room ? 'full' : null;
}

/** What can only be said about animals that were taken away after it has happened. */
export function judgeRemoved({ counts }: World, { removed }: Stroke): Refusal | null {
  if (removed.length > MAX_ANIMALS_AT_ONCE) return 'large';
  const isRare = SPECIES.some(
    (species) =>
      counts[species] < MIN_OF_SPECIES && removed.some((animal) => animal.species === species),
  );
  return isRare ? 'rare' : null;
}

/** Ticks until the disaster of now can be ended by anyone. */
export function calmWait({ disaster, tick }: World): number {
  return disaster ? Math.max(0, disaster.since + CALM_AFTER - tick) : 0;
}
