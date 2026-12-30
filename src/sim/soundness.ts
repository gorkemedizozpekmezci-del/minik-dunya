import { cell } from './cells.ts';
import { FULL, MAX_ANIMALS, MAX_PLANTS, MAX_TICK, WORLD_SIZES, cellCount } from './limits.ts';
import { SPECIES } from './species.ts';
import { TERRAIN_KINDS, Terrain, isFertile, isWalkable } from './terrain.ts';
import type { Snapshot } from './world.ts';

/** Nothing that an animal does takes longer, in ticks. Neither does any weather. */
const LONGEST = 10_000;

const within = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** Whether the engine can go on from a snapshot that comes from a file. */
export function isSound(snapshot: Snapshot): boolean {
  const { size, tick, nextId, terrain, plants, fire, embers, blaze } = snapshot;
  const { width } = WORLD_SIZES[size];
  const cells = cellCount(size);
  if ([terrain, plants, fire, embers].some(({ length }) => length !== cells)) return false;
  if (!within(tick, 0, MAX_TICK) || !within(nextId, 1, MAX_TICK)) return false;
  if (!within(snapshot.weatherEnds, 0, tick + LONGEST)) return false;
  if (SPECIES.some((species) => !within(snapshot.missingSince[species], -1, tick))) return false;

  let burning = false;
  for (let at = 0; at < cells; at++) {
    const kind = cell(terrain, at);
    if (kind >= TERRAIN_KINDS) return false;
    if (cell(plants, at) > (isFertile(kind) ? MAX_PLANTS : 0)) return false;
    if (cell(fire, at) === 0) {
      if (cell(embers, at) > 0) return false;
      continue;
    }
    if (!isFertile(kind) && kind !== Terrain.tree) return false;
    burning = true;
  }
  if (burning !== (blaze !== null)) return false;
  if (blaze && !(within(blaze.at, 0, cells - 1) && within(blaze.burnt, 1, MAX_TICK))) return false;

  if (snapshot.animals.length > MAX_ANIMALS) return false;
  let before = 0;
  return snapshot.animals.every((animal) => {
    const { id, from, at } = animal;
    const inOrder = id > before && within(id, 1, nextId - 1);
    before = id;
    const onLand = [from, at].every(
      (place) => within(place, 0, cells - 1) && isWalkable(cell(terrain, place)),
    );
    const step = Math.max(
      Math.abs((at % width) - (from % width)),
      Math.abs(Math.trunc(at / width) - Math.trunc(from / width)),
    );
    return (
      inOrder &&
      onLand &&
      step <= 1 &&
      within(animal.mother, 0, nextId - 1) &&
      within(animal.other, 0, nextId - 1) &&
      within(animal.destination, 0, cells - 1) &&
      within(animal.age, 0, MAX_TICK) &&
      within(animal.since, 0, tick) &&
      within(animal.until, tick, tick + LONGEST) &&
      [animal.food, animal.water, animal.rest].every((need) => within(need, 0, FULL)) &&
      [animal.breedsAt, animal.huntEnds, animal.huntsAt].every((end) =>
        within(end, 0, tick + LONGEST),
      )
    );
  });
}
