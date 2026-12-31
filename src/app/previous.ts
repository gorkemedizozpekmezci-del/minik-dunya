import { openDB } from 'idb';
import type { Row } from './storage.ts';

/** Where version 1 keeps its worlds. They are only read, so that they stay there as they are. */
export const OLD_NAME = 'minik-dunya';
const OLD_WORLDS = 'worlds';

/** The worlds of version 1 in this browser. */
export async function readPrevious(): Promise<Row[]> {
  const old = { missing: false };
  try {
    const db = await openDB<{ [OLD_WORLDS]: { key: number; value: Row } }>(OLD_NAME, undefined, {
      upgrade: (_, before, __, transaction) => {
        // It was not there. Without this, an empty one would be left behind.
        old.missing = before === 0;
        if (!old.missing) return;
        transaction.done.catch(() => undefined);
        transaction.abort();
      },
    });
    try {
      return await db.getAll(OLD_WORLDS);
    } finally {
      db.close();
    }
  } catch (error) {
    if (old.missing) return [];
    throw error;
  }
}
