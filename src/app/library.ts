import { createStore } from 'zustand/vanilla';
import type { MessageKey } from '../i18n/index.ts';
import type { Progress } from '../live/progress.ts';
import { readLink, type Shared } from '../share/link.ts';
import { MAX_NAMES, newSave, readFile, readSave, toSaveData, type Save } from '../share/save.ts';
import type { Problem } from '../share/schema.ts';
import { MAX_ANIMAL_NAME, MAX_WORLD_NAME, cleanName } from '../share/text.ts';
import type { WorldSetup } from '../sim/index.ts';
import {
  RELOAD_PATIENCE,
  lockWorld,
  openStorage,
  type Release,
  type Row,
  type Storage,
} from './storage.ts';

export const MAX_WORLDS = 40;
/** A world that is left earlier, without having been changed, was only looked at. In ticks. */
const KEPT_AFTER = 200;

/** A world of the list. */
export interface Item {
  /** `null` if the browser cannot keep it. */
  id: number | null;
  savedAt: number;
  /** `null` if it cannot be read. */
  save: Save | null;
}

export interface Notice {
  text: MessageKey;
  error: boolean;
}

export interface LibraryState {
  /** The world on the screen, as it was when it was opened. A new object for every world. */
  current: { id: number | null; save: Save } | null;
  name: string;
  /** What the user calls the animals. */
  names: ReadonlyMap<number, string>;
  /** Saved worlds, from the newest to the oldest. */
  items: readonly Item[];
  notice: Notice | null;
}

/** The running world. */
export interface Source {
  save: () => Promise<Progress | null>;
  /** Whether the user has changed something. */
  readonly touched: boolean;
}

const PROBLEMS = {
  broken: 'notice.broken',
  newer: 'notice.newer',
  large: 'notice.large',
} as const satisfies Record<Problem, MessageKey>;

/** Keeps the worlds of the user: the one on the screen, and all others in the browser. */
export class Library {
  readonly store = createStore<LibraryState>(() => ({
    current: null,
    name: '',
    names: new Map(),
    items: [],
    notice: null,
  }));
  private storage: Storage | null = null;
  private source: { of: LibraryState['current']; world: Source } | null = null;
  private release: Release = () => undefined;
  /** A world that could not be saved while the user is somewhere else. */
  private parked: Save | null = null;
  private kept = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly open: () => Promise<Storage> = openStorage,
    private readonly lock: typeof lockWorld = lockWorld,
  ) {}

  /** Opens the world of a link or the last one, or starts a first one. Also after `close`. */
  start(hash: string, first: () => [string, WorldSetup], shared: string): Promise<void> {
    return this.enqueue(async () => {
      let notice: Notice | null = null;
      if (!this.storage) {
        try {
          this.storage = await this.open();
        } catch {
          notice = { text: 'notice.unavailable', error: true };
        }
        notice ??= await this.copyPrevious();
      }
      const { parked } = this;
      this.parked = null;
      const link = await readLink(hash);
      if (link?.ok && (await this.add(newSave(shared, link.value.setup), false))) {
        this.tell(notice?.error ? notice : sharedNotice(link.value));
        return;
      }
      if (link) notice = link.ok ? this.state.notice : problemNotice(link.problem);
      if (parked) {
        await this.show(null, parked, () => undefined, true);
        this.tell(notice);
        return;
      }
      const items = await this.refresh();
      if (!notice?.error && items[0]?.save === null)
        notice = { text: 'notice.unreadable', error: true };
      const readable = items.flatMap(({ id, save }) => (id !== null && save ? [{ id, save }] : []));
      for (const [index, { id, save }] of readable.entries()) {
        const release = await this.lock(id, index === 0 ? RELOAD_PATIENCE : 0);
        if (release) {
          await this.show(id, save, release, true);
          this.tell(notice);
          return;
        }
        notice ??= { text: 'notice.elsewhere', error: false };
      }
      const [name, setup] = first();
      const save = newSave(name, setup);
      // The user can play even if there is no room to save the world.
      if (!(await this.add(save, false))) await this.show(null, save, () => undefined, false);
      this.tell(notice ?? this.state.notice);
    });
  }

  /** Saves the world on the screen and leaves it. `start` comes back to it. */
  close(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.state.current) return;
      this.kept = true;
      const save = await this.capture();
      if (!(await this.persist())) this.parked = save;
      this.release();
      this.release = () => undefined;
      this.store.setState({ current: null, name: '', names: new Map(), notice: null });
    });
  }

  /** A link that was opened while the app was running already. */
  follow(hash: string, shared: string): Promise<void> {
    return this.enqueue(async () => {
      const link = await readLink(hash);
      if (!link) return;
      if (!link.ok) this.tell(problemNotice(link.problem));
      else if (await this.add(newSave(shared, link.value.setup), false)) {
        this.tell(sharedNotice(link.value));
      }
    });
  }

  /** Starts a new world. Returns whether that was possible. */
  begin(name: string, setup: WorldSetup): Promise<boolean> {
    return this.enqueue(() => this.add(newSave(this.unusedName(name), setup), false));
  }

  /** Opens a world from a file, next to all others. */
  import(text: string, fallback: string): Promise<boolean> {
    return this.enqueue(async () => {
      const reading = readFile(text);
      if (!reading.ok) {
        this.tell(problemNotice(reading.problem));
        return false;
      }
      const save = { ...reading.value, name: reading.value.name || fallback };
      return this.add(save, true);
    });
  }

  /** Opens a world of the list. */
  resume(id: number): Promise<boolean> {
    return this.enqueue(async () => {
      if (this.state.current?.id === id) return true;
      const row = (await this.rows()).find((other) => other.id === id);
      const reading = readSave(row?.data);
      if (!reading.ok) {
        this.tell(problemNotice(reading.problem));
        return false;
      }
      const release = await this.lock(id, 0);
      if (!release) {
        this.tell({ text: 'notice.busy', error: true });
        return false;
      }
      await this.show(id, reading.value, release, true);
      return true;
    });
  }

  rename(id: number | null, text: string): Promise<void> {
    const name = cleanName(text, MAX_WORLD_NAME);
    return this.enqueue(async () => {
      if (name === '') return;
      if (id === this.state.current?.id) {
        this.kept = true;
        this.store.setState({ name });
        await this.persist();
      } else {
        await this.whileLocked(id, async (storage, row) => {
          const reading = readSave(row.data);
          if (!reading.ok) return;
          await storage.put({ ...row, kept: true, data: toSaveData({ ...reading.value, name }) });
        });
      }
      await this.refresh();
    });
  }

  /** Deletes a world for good, but never the one on the screen. */
  remove(id: number): Promise<void> {
    return this.enqueue(async () => {
      if (id === this.state.current?.id) return;
      await this.whileLocked(id, (storage) => storage.remove(id));
      await this.refresh();
    });
  }

  /** An animal gets a name, or its old one back if the text is empty. */
  nameAnimal(id: number, text: string): Promise<void> {
    const name = cleanName(text, MAX_ANIMAL_NAME);
    const names = new Map(this.state.names);
    names.delete(id);
    if (name !== '') names.set(id, name);
    const surplus = names.size - MAX_NAMES;
    for (const old of [...names.keys()].slice(0, Math.max(0, surplus))) names.delete(old);
    this.kept = true;
    this.store.setState({ names });
    return this.save();
  }

  /** The world on the screen, now. */
  async capture(): Promise<Save | null> {
    const { current, name, names } = this.state;
    if (!current) return null;
    const progress = this.source?.of === current ? await this.source.world.save() : null;
    return { ...current.save, ...progress, name, names };
  }

  /** Connects a world that is running to its place in the browser. */
  connect(current: LibraryState['current'], world: Source): () => void {
    const source = { of: current, world };
    this.source = source;
    return () => {
      if (this.source === source) this.source = null;
    };
  }

  save(): Promise<void> {
    return this.enqueue(async () => {
      await this.persist();
    });
  }

  /** Brings the list up to date. */
  list(): Promise<void> {
    return this.enqueue(async () => {
      await this.persist();
      await this.refresh();
    });
  }

  tell(notice: Notice | null): void {
    this.store.setState({ notice });
  }

  private get state(): LibraryState {
    return this.store.getState();
  }

  /** One after the other, so that two clicks cannot get mixed up. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Worlds of version 1 are taken over when the new version starts for the first time. */
  private async copyPrevious(): Promise<Notice | null> {
    try {
      const copied = await this.storage?.copyPrevious();
      if (copied?.busy) return { text: 'notice.elsewhere', error: false };
      return copied?.count ? { text: 'notice.copied', error: false } : null;
    } catch {
      return { text: 'notice.notCopied', error: true };
    }
  }

  /** All rows, or none if the browser fails. */
  private async rows(): Promise<Row[]> {
    try {
      return (await this.storage?.all()) ?? [];
    } catch {
      this.tell({ text: 'notice.unavailable', error: true });
      return [];
    }
  }

  private async refresh(): Promise<readonly Item[]> {
    const items = (await this.rows())
      .toSorted((a, b) => b.savedAt - a.savedAt)
      .map(({ id, savedAt, data }): Item => {
        const reading = readSave(data);
        return { id, savedAt, save: reading.ok ? reading.value : null };
      });
    // The world on the screen as it is now. What the browser has of it may be old, or missing.
    const { current } = this.state;
    if (current) {
      const live = { id: current.id, savedAt: Date.now(), save: await this.capture() };
      const at = items.findIndex(({ id }) => id === current.id);
      if (at < 0) items.unshift(live);
      else items[at] = { ...live, savedAt: items[at]?.savedAt ?? live.savedAt };
    }
    this.store.setState({ items });
    return items;
  }

  private async whileLocked(
    id: number | null,
    work: (storage: Storage, row: Row) => Promise<void>,
  ): Promise<void> {
    const row = (await this.rows()).find((other) => other.id === id);
    if (!row || !this.storage) return;
    const release = await this.lock(row.id, 0);
    if (!release) {
      this.tell({ text: 'notice.busy', error: true });
      return;
    }
    try {
      await work(this.storage, row);
    } catch {
      this.tell({ text: 'notice.unsaved', error: true });
    } finally {
      release();
    }
  }

  /** Adds a world to the browser and shows it. */
  private async add(save: Save, kept: boolean): Promise<boolean> {
    const { storage } = this;
    if (!storage) {
      await this.show(null, save, () => undefined, kept);
      return true;
    }
    const { current } = this.state;
    const others = (await this.rows()).filter(({ id }) => id !== current?.id);
    const stays = typeof current?.id === 'number' && (await this.staysInList());
    if (others.length + (stays ? 1 : 0) >= MAX_WORLDS) {
      this.tell({ text: 'notice.full', error: true });
      return false;
    }
    try {
      const id = await storage.add({ savedAt: Date.now(), kept, data: toSaveData(save) });
      const release = await this.lock(id, 0);
      await this.show(id, save, release ?? (() => undefined), kept);
    } catch {
      await this.show(null, save, () => undefined, kept);
      this.tell({ text: 'notice.unsaved', error: true });
    }
    return true;
  }

  /** Saves the world on the screen, and puts another one in its place. */
  private async show(
    id: number | null,
    save: Save,
    release: Release,
    kept: boolean,
  ): Promise<void> {
    await this.persist(true);
    this.release();
    this.release = release;
    this.kept = kept;
    const { name, names } = save;
    this.store.setState({ current: { id, save }, name, names, notice: null });
  }

  /** Whether the world on the screen is kept when the user leaves it. */
  private async staysInList(): Promise<boolean> {
    const { state, source } = this;
    if (this.kept || source?.of !== state.current) return true;
    return source.world.touched || isPlayed(await source.world.save());
  }

  /** Tells whether the browser has the world as it is now. */
  private async persist(leaving = false): Promise<boolean> {
    const { storage, state, source } = this;
    const id = state.current?.id ?? null;
    if (id === null || !storage) return false;
    // Without a source, or if it has failed, it is still as it was opened.
    if (source?.of !== state.current) return true;
    const progress = await source.world.save();
    if (!progress || !state.current) return true;
    this.kept ||= source.world.touched || isPlayed(progress);
    try {
      if (leaving && !this.kept) {
        // It was only looked at.
        await storage.remove(id);
        return true;
      }
      const { name, names } = this.state;
      const save = { ...state.current.save, ...progress, name, names };
      await storage.put({ id, savedAt: Date.now(), kept: this.kept, data: toSaveData(save) });
      if (this.state.notice?.text === 'notice.unsaved') this.tell(null);
      return true;
    } catch {
      this.tell({ text: 'notice.unsaved', error: true });
      return false;
    }
  }

  private unusedName(name: string): string {
    const used = new Set(this.state.items.map(({ save }) => save?.name).concat(this.state.name));
    let unused = name;
    for (let number = 2; used.has(unused); number++) unused = `${name} ${number}`;
    return unused;
  }
}

/** A world that has failed is kept as it was saved. */
const isPlayed = (progress: Progress | null) =>
  progress === null || progress.world.tick >= KEPT_AFTER;

const sharedNotice = ({ old }: Shared): Notice => ({
  text: old ? 'notice.sharedOld' : 'notice.shared',
  error: false,
});

const problemNotice = (problem: Problem): Notice => ({ text: PROBLEMS[problem], error: true });

export const library = new Library();
