import { openDB } from 'idb';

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
}

const NAME = 'minik-dunya';
const WORLDS = 'worlds';

export async function openStorage(): Promise<Storage> {
  const db = await openDB<{ [WORLDS]: { key: number; value: Row } }>(NAME, 1, {
    upgrade: (created) => {
      created.createObjectStore(WORLDS, { keyPath: 'id', autoIncrement: true });
    },
  });
  return {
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
export async function lockWorld(id: number, patience: number): Promise<Release | null> {
  // Some older browsers cannot do this. Then nobody waits for anybody.
  const locks = (navigator as Partial<Navigator>).locks;
  if (!locks) return () => undefined;
  return new Promise((resolve) => {
    locks
      .request(
        `${NAME}:${id}`,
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
