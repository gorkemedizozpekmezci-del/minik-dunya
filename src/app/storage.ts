import { openDB, type DBSchema } from 'idb';
import { OLD_NAME, readPrevious } from './previous.ts';

/** A world in the browser. What it holds is only trusted after `readSave`. */
export interface Row {
  id: number;
  savedAt: number;
  /** Stays in the list even if it was hardly played. */
  kept: boolean;
  data: unknown;
}

export interface Storage {
  all: () => Promise<Row[]>;
  /** Returns the id of the new row. */
  add: (row: Omit<Row, 'id'>) => Promise<number>;
  put: (row: Row) => Promise<void>;
  remove: (id: number) => Promise<void>;
  /** Copies the worlds of version 1, each of them once in the life of this browser. */
  copyPrevious: () => Promise<Copied>;
}

/** How many worlds were copied, and whether some are left because another tab still has them. */
export interface Copied {
  count: number;
  busy: boolean;
}

/** Version 1 has a database of its own, see `previous.ts`. */
const NAME = 'minik-dunya-2';
const WORLDS = 'worlds';
/** The ids of the worlds of version 1 that were copied. Who deletes a copy does not get it back. */
const COPIED = 'copied';
/** How long a page waits for its world after a reload, in milliseconds. */
export const RELOAD_PATIENCE = 1500;

interface Tables extends DBSchema {
  [WORLDS]: { key: number; value: Row };
  [COPIED]: { key: number; value: number };
}

export async function openStorage(lock: typeof lockWorld = lockWorld): Promise<Storage> {
  const db = await openDB<Tables>(NAME, 1, {
    upgrade: (created) => {
      created.createObjectStore(WORLDS, { keyPath: 'id', autoIncrement: true });
      created.createObjectStore(COPIED);
    },
  });
  return {
    copyPrevious: async () => {
      const known = new Set(await db.getAllKeys(COPIED));
      const old = (await readPrevious()).filter(({ id }) => !known.has(id));
      const releases = await Promise.all(old.map(({ id }) => lock(id, RELOAD_PATIENCE, OLD_NAME)));
      try {
        // Read again: a tab that has just let go of its world has saved it before.
        const free = new Set(old.flatMap(({ id }, index) => (releases[index] ? [id] : [])));
        const rows = free.size > 0 ? await readPrevious() : [];
        // All of them or none. Another tab may be doing the same.
        const change = db.transaction([WORLDS, COPIED], 'readwrite');
        const [worlds, copied] = [change.objectStore(WORLDS), change.objectStore(COPIED)];
        const copy = async ({ id, ...row }: Row): Promise<number> => {
          if ((await copied.getKey(id)) !== undefined) return 0;
          await Promise.all([worlds.add(row as Row), copied.add(id, id)]);
          return 1;
        };
        const copies = rows.filter(({ id }) => free.has(id)).map(copy);
        const [, ...counts] = await Promise.all([change.done, ...copies]);
        const count = counts.reduce((sum, one) => sum + one, 0);
        return { count, busy: free.size < old.length };
      } finally {
        for (const release of releases) release?.();
      }
    },
    all: () => db.getAll(WORLDS),
    // The database gives it an id.
    add: (row) => db.add(WORLDS, row as Row),
    put: async (row) => {
      await db.put(WORLDS, row);
    },
    remove: (id) => db.delete(WORLDS, id),
  };
}

/** Lets go of a world. */
export type Release = () => void;

/**
 * Takes a world for this tab, so that two tabs do not write over each other. It is `null` if
 * another tab still has it after some milliseconds of patience.
 */
export async function lockWorld(
  id: number,
  patience: number,
  name = NAME,
): Promise<Release | null> {
  // Some older browsers cannot do this. Then nobody waits for anybody.
  const locks = (navigator as Partial<Navigator>).locks;
  if (!locks) return () => undefined;
  return new Promise((resolve) => {
    locks
      .request(
        `${name}:${id}`,
        patience > 0 ? { signal: AbortSignal.timeout(patience) } : { ifAvailable: true },
        (lock) => {
          if (!lock) {
            resolve(null);
            return;
          }
          return new Promise<void>((release) => {
            resolve(release);
          });
        },
      )
      .catch(() => {
        resolve(null);
      });
  });
}
