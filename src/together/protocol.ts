import { z } from 'zod';
import { pack, unpack } from '../share/bytes.ts';
import { failed, versionSchema, wholeNumber, type Problem, type Reading } from '../share/schema.ts';
import { notesSchema, type VisitorNote } from './notes.ts';
import { animalSchema, id, place, time, toWorldData, worldSchema } from '../share/snapshot.ts';
import {
  BRUSH_SIZES,
  DISASTERS,
  ENGINE_VERSION,
  GROUND_BRUSHES,
  MAX_ANIMALS,
  MAX_PLANTS,
  SPECIES,
  TERRAIN_KINDS,
  WEATHERS,
  isSound,
  type Action,
  type Mend,
  type Snapshot,
} from '../sim/index.ts';

/**
 * What the keeper of a shared world and those who look at it say to each other. Neither of them trusts
 * the other one: whatever comes in is measured first, and has to be exactly one of these messages.
 */

/** Raise it whenever a message changes. Both sides have to have the same one. */
export const PROTOCOL_VERSION = 1;

/** A message to the keeper, in bytes. The longest stroke needs less than a quarter of it. */
export const MAX_TO_KEEPER = 4096;
/** A message from the keeper, except for the world itself. Most of it are animals that come back. */
const MAX_FROM_KEEPER = 600_000;
/** The world as it is sent, and after unpacking. Real ones have a tenth and a third of it. */
const MAX_PACKED = 1_000_000;
const MAX_UNPACKED = 3_000_000;

/** So many places belong to one stroke, and it can change so many cells. */
export const MAX_PLACES = 48;
export const MAX_CELLS = 300;

const places = z.array(place).min(1).max(MAX_PLACES);
const brush = z.enum([...GROUND_BRUSHES, ...SPECIES, 'remove', 'fire']);
const size = z.literal([...BRUSH_SIZES]);
const weather = z.strictObject({ kind: z.literal('weather'), weather: z.enum(WEATHERS) });
const disaster = z.strictObject({
  kind: z.literal('disaster'),
  disaster: z.enum(DISASTERS),
  at: place,
});
const calm = z.strictObject({ kind: z.literal('calm') });

const wishSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('brush'), brush, size, places }),
  weather,
  disaster,
  calm,
  z.strictObject({ kind: z.literal('undo') }),
]);
/** What someone wants to do. Settings belong to nobody, so they are not in here. */
export type Wish = z.infer<typeof wishSchema>;

/** What really happens, after the keeper has agreed. It is the same for all. */
export type SharedAction = Exclude<Action, { kind: 'settings' | 'undo' }>;

const mend = z.strictObject({
  kind: z.literal('mend'),
  cells: z
    .array(
      z.strictObject({
        at: place,
        kind: wholeNumber(0, TERRAIN_KINDS - 1),
        plants: wholeNumber(0, MAX_PLANTS),
      }),
    )
    .max(MAX_CELLS),
  taken: z.array(id).max(MAX_ANIMALS),
  returned: z.array(animalSchema).max(MAX_ANIMALS),
}) satisfies z.ZodType<Mend>;

const actionSchema: z.ZodType<SharedAction> = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('brush'), brush, size, stroke: id, places }),
  weather,
  disaster,
  calm,
  mend,
]);

const toKeeperSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('hello'),
    protocol: versionSchema,
    engine: versionSchema,
    name: z.string().max(200),
    /**
     * Chosen by chance whenever a page is opened, and never shown to others. So the keeper knows that
     * a connection takes the place of one that was lost.
     */
    page: z
      .string()
      .regex(/^[0-9a-f]{32}$/)
      .optional(),
  }),
  /** `n` counts the wishes of a visitor, so that none is heard twice. */
  z.strictObject({ type: z.literal('act'), n: id, wish: wishSchema }),
  /** Asks for the whole world again. */
  z.strictObject({ type: z.literal('resync') }),
]);
export type ToKeeper = z.infer<typeof toKeeperSchema>;

/** Why a wish does not come true. Each of them can be told in one sentence. */
export const REFUSALS = [
  'broken',
  /** It would change nothing, or too much at once. */
  'nothing',
  'large',
  /** This visitor, or all of them together, are too fast. */
  'busy',
  'crowded',
  /** It is too early for this weather or disaster, or for the end of one. */
  'soon',
  /** There are enough animals, or too few of a species to take one away. */
  'full',
  'rare',
  /** Too much or too little water, too few trees, or too much sand and rock. */
  'flooded',
  'dry',
  'cleared',
  'barren',
  /** The owner has stopped the world, or what it may use today is almost used up. */
  'paused',
  'quota',
] as const;
export type Refusal = (typeof REFUSALS)[number];
/** Why the keeper lets someone go, or does not let someone in. */
export const FAREWELLS = [
  'broken',
  /** The name is empty, or nobody wants to read it. */
  'name',
  'rude',
  /** The page is older or newer than the keeper. */
  'outdated',
  'ahead',
  /** Too many are there, in all or from the same address. */
  'full',
  'many',
  /** Too much at once. Nobody can come from there for a while. */
  'flood',
  /** No hello in time. */
  'silent',
  /** All is used up for today. */
  'quota',
] as const;
export type Farewell = (typeof FAREWELLS)[number];

const who = id;
const visitor = z.string().max(200);
const people = wholeNumber(0, 10_000);

const fromKeeperSchema = z.discriminatedUnion('type', [
  /** Something that happens after `tick`. All of them have a number, without any gap. */
  z.strictObject({
    type: z.literal('deed'),
    seq: id,
    tick: time,
    who,
    name: visitor,
    n: id,
    action: actionSchema,
    /** How many cells or animals it has changed. */
    count: id,
    /** The number of the deed that it takes back. */
    undoes: id.nullable(),
  }),
  /** Comes again and again, and shows whether the worlds are still the same. */
  z.strictObject({
    type: z.literal('beat'),
    /** Whether the owner has stopped the world. */
    isPaused: z.boolean(),
    seq: id,
    tick: time,
    print: z.string().regex(/^[0-9a-f]{8}$/),
    people,
  }),
  z.strictObject({
    type: z.literal('refused'),
    n: id.nullable(),
    reason: z.enum(REFUSALS),
    /** In so many seconds, it may work. */
    wait: id,
  }),
]);
/** Also understood by later and earlier versions. */
const byeSchema = z.looseObject({
  type: z.literal('bye'),
  reason: z.enum(FAREWELLS).catch('broken'),
});

const welcomeSchema = z.strictObject({
  type: z.literal('welcome'),
  protocol: z.literal(PROTOCOL_VERSION),
  engine: z.literal(ENGINE_VERSION),
  who,
  name: visitor,
  /** The number of the last deed that the world already knows. */
  seq: id,
  people,
  isPaused: z.boolean(),
  notes: notesSchema,
  waits: z.strictObject({ weather: time, disaster: time, own: id }),
  world: worldSchema,
});

/** How long someone has to wait who has just come. All else can be told from the deeds. */
export interface Waits {
  /** The ticks from which on the weather can be changed, and a disaster can be called. */
  weather: number;
  disaster: number;
  /** So many milliseconds until this visitor can call one. */
  own: number;
}

export interface Welcome {
  type: 'welcome';
  who: number;
  name: string;
  seq: number;
  people: number;
  isPaused: boolean;
  /** What visitors have done, from the oldest to the newest. */
  notes: readonly VisitorNote[];
  waits: Waits;
  world: Snapshot;
}
export interface Bye {
  type: 'bye';
  reason: Farewell;
}
export type FromKeeper = Welcome | Bye | z.infer<typeof fromKeeperSchema>;
export type Deed = Extract<FromKeeper, { type: 'deed' }>;
export type Beat = Extract<FromKeeper, { type: 'beat' }>;

/** Like a file, but the page and the keeper can also be of different versions. */
export type ToKeeperProblem = Problem | 'older';
export type Heard = { ok: true; value: ToKeeper } | { ok: false; problem: ToKeeperProblem };

const isTooLong = (text: string, max: number): boolean =>
  // No character has less than one byte, so most of them do not have to be counted.
  text.length > max || new TextEncoder().encode(text).length > max;

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const helloHeader = z.looseObject({
  type: z.literal('hello'),
  protocol: versionSchema,
  engine: versionSchema,
});

export const writeToKeeper = (message: ToKeeper): string => JSON.stringify(message);

/** Measures a message before it is even parsed. */
export function readToKeeper(data: unknown): Heard {
  if (typeof data !== 'string') return failed('broken');
  if (isTooLong(data, MAX_TO_KEEPER)) return failed('large');
  const message = parse(data);
  const hello = helloHeader.safeParse(message);
  if (hello.success) {
    // Another version may say hello in another way, so this comes before all else.
    const { protocol, engine } = hello.data;
    if (protocol > PROTOCOL_VERSION || engine > ENGINE_VERSION) return failed('newer');
    if (protocol < PROTOCOL_VERSION || engine < ENGINE_VERSION) {
      return { ok: false, problem: 'older' };
    }
  }
  const result = toKeeperSchema.safeParse(message);
  return result.success ? { ok: true, value: result.data } : failed('broken');
}

/** The world is packed, and all the rest is text. */
export async function writeFromKeeper(message: FromKeeper): Promise<string | Uint8Array> {
  if (message.type !== 'welcome') return JSON.stringify(message);
  const data = {
    ...message,
    notes: [...message.notes],
    protocol: PROTOCOL_VERSION,
    engine: ENGINE_VERSION,
    world: toWorldData(message.world),
  } satisfies z.input<typeof welcomeSchema>;
  return await pack(new TextEncoder().encode(JSON.stringify(data)));
}

export async function readFromKeeper(data: unknown): Promise<Reading<FromKeeper>> {
  if (data instanceof Uint8Array) return await readWelcome(data);
  if (typeof data !== 'string') return failed('broken');
  if (isTooLong(data, MAX_FROM_KEEPER)) return failed('large');
  const message = parse(data);
  const bye = byeSchema.safeParse(message);
  if (bye.success) return { ok: true, value: { type: 'bye', reason: bye.data.reason } };
  const result = fromKeeperSchema.safeParse(message);
  return result.success ? { ok: true, value: result.data } : failed('broken');
}

async function readWelcome(packed: Uint8Array): Promise<Reading<Welcome>> {
  if (packed.length > MAX_PACKED) return failed('large');
  const bytes = await unpack(packed.slice(), MAX_UNPACKED);
  if (!bytes) return failed('broken');
  const result = welcomeSchema.safeParse(parse(new TextDecoder().decode(bytes)));
  if (!result.success || !isSound(result.data.world)) return failed('broken');
  const { type, who, name, seq, people: count, isPaused, notes, waits, world } = result.data;
  return {
    ok: true,
    value: { type, who, name, seq, people: count, isPaused, notes, waits, world },
  };
}
