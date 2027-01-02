import { z } from 'zod';

/** A shorter key would be too easy to guess. */
export const MIN_KEY = 32;
const MAX_COMMAND = 1000;

const commandSchema = z.discriminatedUnion('command', [
  z.strictObject({ command: z.literal(['status', 'pause', 'resume', 'clear-notes']) }),
  /** `time` is one of the safe points that `status` tells. */
  z.strictObject({ command: z.literal('back'), time: z.int().min(0) }),
]);
export type OwnerCommand = z.infer<typeof commandSchema>;

const digest = async (text: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/** Takes as long for a key that is almost right as for any other one. */
export async function isKey(given: string, key: string): Promise<boolean> {
  const [one, other] = await Promise.all([digest(given), digest(key)]);
  let difference = 0;
  one.forEach((byte, index) => {
    difference |= byte ^ (other[index] as number);
  });
  return difference === 0;
}

export function keyOf(header: string | null): string {
  return /^Bearer (\S{1,200})$/.exec(header ?? '')?.[1] ?? '';
}

export function readCommand(text: string): OwnerCommand | null {
  if (text.length > MAX_COMMAND) return null;
  try {
    return commandSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}
