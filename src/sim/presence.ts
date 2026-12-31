import { cell } from './cells.ts';
import { distanceBetween } from './paths.ts';
import { SPECIES, type Species } from './species.ts';
import type { Animal, World } from './world.ts';

/** Cells along each side of a block. */
const BLOCK = 8;
const blocksAlong = (cells: number) => Math.trunc((cells + BLOCK - 1) / BLOCK);

/**
 * Who is where. The map is divided into blocks, and each block has a list for every species, so that
 * an animal only looks at those around it. In a crowded world that is most of the work.
 */
export const makeBlocks = (width: number, height: number): Animal[][] =>
  Array.from({ length: blocksAlong(width) * blocksAlong(height) * SPECIES.length }, () => []);

function blockAt(width: number, x: number, y: number, species: Species): number {
  const block = Math.trunc(y / BLOCK) * blocksAlong(width) + Math.trunc(x / BLOCK);
  return block * SPECIES.length + SPECIES.indexOf(species);
}

function blockOf({ blocks, width }: World, { species, at }: Animal): Animal[] {
  return blocks[blockAt(width, at % width, Math.trunc(at / width), species)] as Animal[];
}

/** Counts an animal where it is. */
export function enter(world: World, animal: Animal): void {
  world.crowd[animal.at] = cell(world.crowd, animal.at) + 1;
  blockOf(world, animal).push(animal);
}

/** To be called before an animal goes to another cell, or dies. */
export function leave(world: World, animal: Animal): void {
  world.crowd[animal.at] = cell(world.crowd, animal.at) - 1;
  const block = blockOf(world, animal);
  const last = block.pop();
  if (last && last !== animal) block[block.indexOf(animal)] = last;
}

/**
 * Visits all animals of a species that are within some steps, also the one that is there itself. The
 * order means nothing: whoever chooses one of them has to choose the same one in any order.
 */
export function visitNear(
  world: World,
  species: Species,
  at: number,
  reach: number,
  visit: (other: Animal, distance: number) => void,
): void {
  const { blocks, width, height } = world;
  const x = at % width;
  const y = Math.trunc(at / width);
  const right = Math.min(width - 1, x + reach);
  const bottom = Math.min(height - 1, y + reach);
  const start = (value: number) => Math.trunc(Math.max(0, value - reach) / BLOCK) * BLOCK;
  for (let top = start(y); top <= bottom; top += BLOCK) {
    for (let left = start(x); left <= right; left += BLOCK) {
      for (const other of blocks[blockAt(width, left, top, species)] as Animal[]) {
        const distance = distanceBetween(world, at, other.at);
        if (distance <= reach) visit(other, distance);
      }
    }
  }
}
