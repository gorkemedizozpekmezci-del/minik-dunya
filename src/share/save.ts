import { z } from 'zod';
import { MAX_ENTRIES, startChronicle } from '../live/chronicle.ts';
import { FIRST_INTERVAL, MAX_SAMPLES, startHistory } from '../live/history.ts';
import type { Progress } from '../live/progress.ts';
import {
  CAUSES,
  DISASTERS,
  ENGINE_VERSION,
  MAX_ANIMALS,
  MAX_TICK,
  SEASONS,
  SPECIES,
  TERRAIN_KINDS,
  WEATHERS,
  cellCount,
  countAnimals,
  createWorld,
  forSpecies,
  isSound,
  takeSnapshot,
  type Species,
  type WorldSetup,
} from '../sim/index.ts';
import { encodeBytes } from './bytes.ts';
import { countsSchema, failed, versionSchema, wholeNumber, type Reading } from './schema.ts';
import { bytes, id, place, species, time, toWorldData, worldSchema } from './snapshot.ts';
import { MAX_ANIMAL_NAME, MAX_WORLD_NAME, cleanName } from './text.ts';
import { V1, upgradeSave } from './v1.ts';

/** A world as it is kept in the browser and in files. */
export interface Save extends Progress {
  name: string;
  /** How it began, for links. The seed and the size are those of the world. */
  start: { terrain: Uint8Array; animals: Record<Species, number> };
  /** The names that a user gave to animals, by their ids. */
  names: ReadonlyMap<number, string>;
}

const FORMAT = 'minik-dunya';
/** Version 2.1 has more sizes of worlds. Without a number of its own, 2.0.0 would call them broken. */
const VERSION = 3;
/** The format of 2.0.0. All else in it is the same. */
const BEFORE = 2;
/** The oldest names are forgotten when there are more. */
export const MAX_NAMES = 500;
/** Characters of a file. Real ones have less than half as many. */
export const MAX_FILE = 4_000_000;

export function newSave(name: string, setup: WorldSetup): Save {
  const world = createWorld(setup);
  const counts = countAnimals(world);
  return {
    name,
    start: { terrain: setup.terrain.slice(), animals: { ...setup.animals } },
    names: new Map(),
    world: takeSnapshot(world),
    chronicle: startChronicle(counts),
    history: startHistory(counts),
  };
}

const name = (max: number) =>
  z
    .string()
    .max(1000)
    .transform((text) => cleanName(text, max));

const count = wholeNumber(0, MAX_TICK);
const noteSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('arrived'), species, count }),
  z.strictObject({ kind: z.literal('gone'), species }),
  z.strictObject({ kind: z.literal('firstborn'), species, mother: id }),
  z.strictObject({ kind: z.literal('many'), species, count }),
  z.strictObject({ kind: z.literal('young'), mother: id, count }),
  z.strictObject({ kind: z.literal('split'), mother: id }),
  z.strictObject({ kind: z.literal('died'), id, cause: z.enum(CAUSES) }),
  z.strictObject({ kind: z.literal('caught'), id, hunter: species }),
  z.strictObject({ kind: z.literal('weather'), weather: z.enum(WEATHERS) }),
  z.strictObject({ kind: z.literal('season'), season: z.enum(SEASONS) }),
  z.strictObject({ kind: z.literal('fire') }),
  z.strictObject({ kind: z.literal('fireEnded'), count }),
  z.strictObject({ kind: z.literal('disaster'), disaster: z.enum(DISASTERS) }),
  z.strictObject({ kind: z.literal('disasterEnded'), disaster: z.enum(DISASTERS), count }),
]);

const headerSchema = z.looseObject({
  format: z.literal(FORMAT),
  version: versionSchema,
  engine: versionSchema,
});

const saveSchema = z.strictObject({
  format: z.literal(FORMAT),
  version: z.literal([BEFORE, VERSION]),
  // Older worlds have been upgraded by now.
  engine: z.literal(ENGINE_VERSION),
  name: name(MAX_WORLD_NAME),
  start: z.strictObject({ terrain: bytes, animals: countsSchema }),
  names: z.array(z.tuple([id, name(MAX_ANIMAL_NAME)])).max(MAX_NAMES),
  world: worldSchema,
  chronicle: z.strictObject({
    entries: z
      .array(z.strictObject({ tick: time, at: place.nullable(), note: noteSchema }))
      .max(MAX_ENTRIES),
    firstborn: z.array(species).max(SPECIES.length),
    most: countsSchema,
  }),
  history: z.strictObject({
    interval: wholeNumber(FIRST_INTERVAL, MAX_TICK),
    counts: z.strictObject(
      forSpecies(() => z.array(wholeNumber(0, MAX_ANIMALS)).min(1).max(MAX_SAMPLES)),
    ),
  }),
});

/** Plain data for a file or a database. */
export type SaveData = z.input<typeof saveSchema>;

export function toSaveData({ name: worldName, start, names, world, ...rest }: Save): SaveData {
  return {
    format: FORMAT,
    version: VERSION,
    engine: ENGINE_VERSION,
    name: worldName,
    start: { terrain: encodeBytes(start.terrain), animals: start.animals },
    names: [...names],
    world: toWorldData(world),
    chronicle: {
      entries: [...rest.chronicle.entries],
      firstborn: [...rest.chronicle.firstborn],
      most: rest.chronicle.most,
    },
    history: {
      interval: rest.history.interval,
      counts: forSpecies((kind) => [...rest.history.counts[kind]]),
    },
  };
}

/** Takes nothing that is not exactly a world that the engine can go on with. */
export function readSave(data: unknown): Reading<Save> {
  const header = headerSchema.safeParse(data);
  if (!header.success) return failed('broken');
  const { version, engine } = header.data;
  if (version > VERSION || engine > ENGINE_VERSION) return failed('newer');
  const result = saveSchema.safeParse(version === V1.version ? upgradeSave(data) : data);
  if (!result.success) return failed('broken');
  const { start, names, world, chronicle, history, name: worldName } = result.data;
  const cells = cellCount(world.size);
  const samples = Math.floor(world.tick / history.interval) + 1;
  const fits =
    isSound(world) &&
    start.terrain.length === cells &&
    start.terrain.every((kind) => kind < TERRAIN_KINDS) &&
    chronicle.entries.every(({ tick, at }) => tick <= world.tick && (at ?? 0) < cells) &&
    SPECIES.every((kind) => history.counts[kind].length === samples);
  if (!fits) return failed('broken');
  return {
    ok: true,
    value: {
      name: worldName,
      start,
      names: new Map(names.filter(([, text]) => text !== '')),
      world,
      chronicle,
      history,
    },
  };
}

export function readFile(text: string): Reading<Save> {
  if (text.length > MAX_FILE) return failed('large');
  try {
    return readSave(JSON.parse(text));
  } catch {
    return failed('broken');
  }
}
