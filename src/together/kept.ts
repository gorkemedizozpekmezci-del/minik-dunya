import { z } from 'zod';
import { pack, unpack } from '../share/bytes.ts';
import { id, time, toWorldData, worldSchema } from '../share/snapshot.ts';
import { ENGINE_VERSION, isSound, type Snapshot } from '../sim/index.ts';
import { notesSchema, type VisitorNote } from './notes.ts';

/** All that has to be kept of a shared world while nobody is there. */
export interface KeptWorld {
  world: Snapshot;
  /** The number of the last deed. */
  seq: number;
  /** From the oldest to the newest. */
  notes: readonly VisitorNote[];
  /** The ticks from which on someone can call a disaster again, or another weather. */
  nextDisaster: number;
  nextWeather: number;
  /** Whether the owner has stopped it. */
  isPaused: boolean;
}

const FORMAT = 'minik-dunya-toplu';
const VERSION = 1;
const MAX_UNPACKED = 3_000_000;

const keptSchema = z.strictObject({
  format: z.literal(FORMAT),
  version: z.literal(VERSION),
  engine: z.literal(ENGINE_VERSION),
  seq: id,
  notes: notesSchema,
  nextDisaster: time,
  nextWeather: time,
  isPaused: z.boolean(),
  world: worldSchema,
});

/** A world that nobody has changed yet. */
export const newKept = (world: Snapshot): KeptWorld => ({
  world,
  seq: 0,
  notes: [],
  nextDisaster: 0,
  nextWeather: 0,
  isPaused: false,
});

export async function writeKept({ world, notes, ...rest }: KeptWorld): Promise<Uint8Array> {
  const data = {
    format: FORMAT,
    version: VERSION,
    engine: ENGINE_VERSION,
    ...rest,
    notes: [...notes],
    world: toWorldData(world),
  } satisfies z.input<typeof keptSchema>;
  return await pack(new TextEncoder().encode(JSON.stringify(data)));
}

/** The world, or `null` if this is not one that the engine can go on with. */
export async function readKept(packed: Uint8Array): Promise<KeptWorld | null> {
  const bytes = await unpack(packed.slice(), MAX_UNPACKED);
  if (!bytes) return null;
  try {
    const result = keptSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    if (!result.success || !isSound(result.data.world)) return null;
    const { world, seq, notes, nextDisaster, nextWeather, isPaused } = result.data;
    return { world, seq, notes, nextDisaster, nextWeather, isPaused };
  } catch {
    return null;
  }
}
