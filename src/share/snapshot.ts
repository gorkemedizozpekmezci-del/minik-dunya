import { z } from 'zod';
import {
  ACTIVITIES,
  DISASTERS,
  FULL,
  GENES,
  MAX_ANIMALS,
  MAX_TICK,
  MOST,
  SPECIES,
  WEATHERS,
  WIND_DIRECTIONS,
  WIND_STRENGTHS,
  cellCount,
  forSpecies,
  type Animal,
  type Genes,
  type Snapshot,
} from '../sim/index.ts';
import { decodeBytes, encodeBytes } from './bytes.ts';
import { seedSchema, settingsSchema, sizeSchema, wholeNumber } from './schema.ts';

/** How a snapshot of a world looks as plain data, in files as well as on its way to others. */
export const bytes = z.string().max(56_000).transform(decodeBytes).pipe(z.instanceof(Uint8Array));

export const id = wholeNumber(0, MAX_TICK);
export const place = wholeNumber(0, cellCount('giant') - 1);
export const time = wholeNumber(0, MAX_TICK * 2);
const need = wholeNumber(0, FULL);
export const species = z.enum(SPECIES);
const gene = (name: keyof Genes) => wholeNumber(0, GENES[name] - 1);

export const animalSchema = z.strictObject({
  id,
  species,
  mother: id,
  generation: wholeNumber(1, MAX_TICK),
  young: id,
  shade: gene('shade'),
  pattern: gene('pattern'),
  build: gene('build'),
  age: time,
  from: place,
  at: place,
  since: time,
  until: time,
  activity: z.enum(ACTIVITIES),
  facing: z.literal([1, -1]),
  food: need,
  water: need,
  rest: need,
  other: id,
  destination: place,
  breedsAt: time,
  huntEnds: time,
  huntsAt: time,
}) satisfies z.ZodType<Animal>;

export const worldSchema = z.strictObject({
  seed: seedSchema,
  size: sizeSchema,
  settings: settingsSchema,
  tick: time,
  terrain: bytes,
  plants: bytes,
  dug: bytes,
  ice: bytes,
  fire: bytes,
  embers: bytes,
  animals: z.array(animalSchema).max(MAX_ANIMALS),
  nextId: id,
  missingSince: z.strictObject(forSpecies(() => wholeNumber(-1, MAX_TICK))),
  weather: z.enum(WEATHERS),
  weatherEnds: time,
  windDirection: wholeNumber(0, WIND_DIRECTIONS - 1),
  windStrength: wholeNumber(0, WIND_STRENGTHS - 1),
  moisture: wholeNumber(0, MOST),
  snow: wholeNumber(0, MOST),
  blaze: z.strictObject({ at: place, burnt: time }).nullable(),
  disaster: z
    .strictObject({
      kind: z.enum(DISASTERS),
      at: place,
      since: time,
      until: time,
      mark: place,
      marked: time,
      passed: time,
      count: time,
    })
    .nullable(),
  quietUntil: time,
  flood: bytes,
  cracks: bytes,
}) satisfies z.ZodType<Snapshot>;

export type WorldData = z.input<typeof worldSchema>;

export function toWorldData(world: Snapshot): WorldData {
  const { terrain, plants, dug, ice, fire, embers, flood, cracks, animals, ...values } = world;
  return {
    ...values,
    terrain: encodeBytes(terrain),
    plants: encodeBytes(plants),
    dug: encodeBytes(dug),
    ice: encodeBytes(ice),
    fire: encodeBytes(fire),
    embers: encodeBytes(embers),
    flood: encodeBytes(flood),
    cracks: encodeBytes(cracks),
    animals: [...animals],
  };
}
