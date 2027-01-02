import { z } from 'zod';
import { id, place, time } from '../share/snapshot.ts';
import {
  DISASTERS,
  GROUND_BRUSHES,
  SPECIES,
  WEATHERS,
  type Brush,
  type DisasterKind,
  type Weather,
} from '../sim/index.ts';
import { MAX_NOTES, NAME_TIME } from './limits.ts';
import type { Deed } from './protocol.ts';

/** What someone has done. It is data and no text, so that all can read it in their own language. */
export type Doing =
  | { kind: 'brush'; brush: Brush; count: number }
  | { kind: 'weather'; weather: Weather }
  | { kind: 'disaster'; disaster: DisasterKind }
  | { kind: 'calm' };

export interface VisitorNote {
  /** The number of the deed. */
  seq: number;
  tick: number;
  /** When it was, in milliseconds since 1970. */
  time: number;
  /** Empty after a while. */
  name: string;
  /** The cell where it was, or `null` if it was everywhere. */
  at: number | null;
  doing: Doing;
}

const doing: z.ZodType<Doing> = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('brush'),
    brush: z.enum([...GROUND_BRUSHES, ...SPECIES, 'remove', 'fire']),
    count: id,
  }),
  z.strictObject({ kind: z.literal('weather'), weather: z.enum(WEATHERS) }),
  z.strictObject({ kind: z.literal('disaster'), disaster: z.enum(DISASTERS) }),
  z.strictObject({ kind: z.literal('calm') }),
]);

export const notesSchema = z
  .array(
    z.strictObject({
      seq: id,
      tick: time,
      time: z.int().min(0),
      name: z.string().max(200),
      at: place.nullable(),
      doing,
    }),
  )
  .max(MAX_NOTES);

/** One note for each deed, and none any more for what was taken back. Always a new array. */
export function addDeed(
  notes: readonly VisitorNote[],
  { seq, tick, name, action, count, undoes }: Omit<Deed, 'type' | 'who' | 'n'>,
  now: number,
): VisitorNote[] {
  if (action.kind === 'mend') return notes.filter((note) => note.seq !== undoes);
  const note = { seq, tick, time: now, name };
  const write = (at: number | null, what: Doing) =>
    [...notes, { ...note, at, doing: what }].slice(-MAX_NOTES);
  if (action.kind === 'brush') {
    const { brush, places } = action;
    const middle = places[Math.trunc(places.length / 2)] ?? null;
    return write(middle, { kind: 'brush', brush, count });
  }
  if (action.kind === 'weather') return write(null, { kind: 'weather', weather: action.weather });
  if (action.kind === 'calm') return write(null, { kind: 'calm' });
  const { disaster, at } = action;
  const isSomewhere = disaster === 'tornado' || disaster === 'quake';
  return write(isSomewhere ? at : null, { kind: 'disaster', disaster });
}

/** Names do not stay forever. What has happened does. */
export function forgetNames(notes: readonly VisitorNote[], now: number): VisitorNote[] {
  return notes.map((note) => (now - note.time > NAME_TIME ? { ...note, name: '' } : note));
}
