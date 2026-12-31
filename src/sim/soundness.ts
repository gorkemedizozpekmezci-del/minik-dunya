import { cell } from './cells.ts';
import { MOST, WIND_DIRECTIONS, WIND_STRENGTHS } from './climate.ts';
import { MAX_CRACK } from './disasters.ts';
import { GENES, GENE_NAMES } from './heredity.ts';
import { canBe } from './habitat.ts';
import { wayAshore } from './ice.ts';
import { FULL, MAX_DUG, MAX_PLANTS, MAX_TICK, WORLD_SIZES, cellCount } from './limits.ts';
import { SETTINGS } from './settings.ts';
import { SPECIES, TRAITS } from './species.ts';
import { TERRAIN_KINDS, Terrain, canGrow, isFertile } from './terrain.ts';
import type { Animal, Snapshot } from './world.ts';

/**
 * Nothing that an animal does takes longer, in ticks. Neither does any weather. Some wait very long
 * for their next young, the more so with the setting for it.
 */
const LONGEST = Math.max(
  10_000,
  ...SPECIES.map((species) =>
    Math.trunc((TRAITS[species].breedingPause * 100) / SETTINGS.breeding.min),
  ),
);

const within = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** Whether an animal can have such parents, so many young and such looks. */
function isFamilySound(animal: Readonly<Animal>, { tick, nextId }: Snapshot): boolean {
  const { id, mother, generation, young, species } = animal;
  // In version 1, animals grew up in less time, but not in less than half of it.
  const generations = 2 + Math.trunc((tick * 2) / TRAITS[species].adultAge);
  return (
    // Mothers are older than their young. Who has none is the first of its family.
    within(mother, 0, id - 1) &&
    within(generation, mother === 0 ? 1 : 2, mother === 0 ? 1 : generations) &&
    // They all came later than both of their parents.
    within(young, 0, nextId - 1 - id) &&
    GENE_NAMES.every((name) => within(animal[name], 0, GENES[name] - 1))
  );
}

function isDisasterSound({ disaster, quietUntil, tick }: Snapshot, cells: number): boolean {
  if (!within(quietUntil, 0, tick + LONGEST)) return false;
  if (!disaster) return true;
  const { at, since, until, mark, marked, passed, count } = disaster;
  return (
    [at, mark].every((place) => within(place, 0, cells - 1)) &&
    within(since, 0, tick) &&
    within(marked, since, tick) &&
    within(until, tick + 1, tick + LONGEST) &&
    [passed, count].every((number) => within(number, 0, MAX_TICK))
  );
}

/** Whether the engine can go on from a snapshot that comes from a file. */
export function isSound(snapshot: Snapshot): boolean {
  const { size, tick, nextId, terrain, plants, dug, ice, fire, embers, blaze } = snapshot;
  const { flood, cracks } = snapshot;
  const { width, capacity } = WORLD_SIZES[size];
  const cells = cellCount(size);
  if (
    [terrain, plants, dug, ice, fire, embers, flood, cracks].some(({ length }) => length !== cells)
  ) {
    return false;
  }
  if (!within(tick, 0, MAX_TICK) || !within(nextId, 1, MAX_TICK)) return false;
  if (!within(snapshot.weatherEnds, 0, tick + LONGEST)) return false;
  if (!within(snapshot.windDirection, 0, WIND_DIRECTIONS - 1)) return false;
  if (!within(snapshot.windStrength, 0, WIND_STRENGTHS - 1)) return false;
  if (!within(snapshot.moisture, 0, MOST) || !within(snapshot.snow, 0, MOST)) return false;
  if (!isDisasterSound(snapshot, cells)) return false;
  if (SPECIES.some((species) => !within(snapshot.missingSince[species], -1, tick))) return false;

  let burning = false;
  for (let at = 0; at < cells; at++) {
    const kind = cell(terrain, at);
    if (kind >= TERRAIN_KINDS) return false;
    if (cell(plants, at) > (canGrow(kind) ? MAX_PLANTS : 0)) return false;
    if (cell(dug, at) > (kind === Terrain.meadow ? MAX_DUG : 0)) return false;
    if (cell(ice, at) > (kind === Terrain.water ? 1 : 0)) return false;
    if (cell(cracks, at) > (kind === Terrain.water ? 0 : MAX_CRACK)) return false;
    const dry =
      snapshot.disaster?.kind !== 'flood' || kind === Terrain.water || kind === Terrain.rock;
    if (cell(flood, at) > (dry || cell(fire, at) > 0 ? 0 : 1)) return false;
    if (cell(fire, at) === 0) {
      if (cell(embers, at) > 0) return false;
      continue;
    }
    if (!isFertile(kind)) return false;
    burning = true;
  }
  if (burning !== (blaze !== null)) return false;
  if (blaze && !(within(blaze.at, 0, cells - 1) && within(blaze.burnt, 1, MAX_TICK))) return false;

  if (snapshot.animals.length > capacity) return false;
  let before = 0;
  return snapshot.animals.every((animal) => {
    const { id, species, from, at } = animal;
    const inOrder = id > before && within(id, 1, nextId - 1);
    before = id;
    const inPlace = [from, at].every(
      (place) => within(place, 0, cells - 1) && canBe(snapshot, species, place),
    );
    const step = Math.max(
      Math.abs((at % width) - (from % width)),
      Math.abs(Math.trunc(at / width) - Math.trunc(from / width)),
    );
    return (
      inOrder &&
      inPlace &&
      (TRAITS[species].lives !== 'land' ||
        wayAshore({ terrain, ice, flood, width }, at) !== null) &&
      step <= 1 &&
      isFamilySound(animal, snapshot) &&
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
