import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { writeLink } from '../share/link.ts';
import { MAX_NAMES, newSave, toSaveData } from '../share/save.ts';
import {
  DEFAULT_SETTINGS,
  fingerprint,
  forSpecies,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type World,
} from '../sim/index.ts';
import linksText from '../share/v1/links.json?raw';
import rowsText from '../share/v1/rows.json?raw';
import { makeSetup } from '../sim/testing.ts';
import { Library, MAX_WORLDS } from './library.ts';
import { openStorage, type Release, type Row, type Storage } from './storage.ts';

const first = (): [string, ReturnType<typeof makeSetup>] => ['Lakeside', makeSetup()];

/** What the tabs of a browser hold. */
let held: Set<number>;
const lock = (id: number): Promise<Release | null> => {
  if (held.has(id)) return Promise.resolve(null);
  held.add(id);
  return Promise.resolve(() => held.delete(id));
};

/** A page with a library, and a world that runs in place of the worker. */
class Tab {
  readonly library: Library;
  world: World | undefined;
  touched = false;

  constructor(open: () => Promise<Storage> = openStorage) {
    this.library = new Library(open, lock);
    this.library.store.subscribe(({ current }, before) => {
      if (!current || current === before.current) return;
      const { save } = current;
      const world = restoreWorld(save.world);
      this.world = world;
      this.touched = false;
      const { chronicle } = save;
      const isTouched = () => this.touched;
      this.library.connect(current, {
        get touched() {
          return isTouched();
        },
        save: () => {
          const { interval } = save.history;
          const samples = Math.floor(world.tick / interval) + 1;
          const row = new Array<number>(samples).fill(1);
          const history = { interval, counts: forSpecies(() => row) };
          return Promise.resolve({ world: takeSnapshot(world), chronicle, history });
        },
      });
    });
  }

  get state() {
    return this.library.store.getState();
  }

  async start(hash = ''): Promise<this> {
    await this.library.start(hash, first, 'Shared');
    return this;
  }

  play(ticks: number): void {
    if (this.world) for (let i = 0; i < ticks; i++) stepWorld(this.world);
  }

  get code(): string {
    return this.world ? fingerprint(this.world) : '';
  }

  get names(): (string | undefined)[] {
    return this.state.items.map(({ save }) => save?.name);
  }

  /** The browser closes a tab without telling it. */
  crash(): void {
    const id = this.state.current?.id;
    if (typeof id === 'number') held.delete(id);
  }
}

beforeEach(() => {
  held = new Set();
  vi.stubGlobal('indexedDB', new IDBFactory());
});

/** The database that version 1.0.0 has left in a real browser. */
const old = JSON.parse(rowsText) as Row[];
const openOld = () =>
  openDB('minik-dunya', 1, {
    upgrade: (db) => db.createObjectStore('worlds', { keyPath: 'id', autoIncrement: true }),
  });
async function installOld(rows = old): Promise<void> {
  const db = await openOld();
  for (const row of rows) await db.put('worlds', row);
  db.close();
}

describe('worlds of version 1', () => {
  it('come along once, and stay where they were', async () => {
    await installOld();
    const tab = await new Tab().start();
    expect(tab.state).toMatchObject({ name: 'Forest', notice: { text: 'notice.copied' } });
    await tab.library.list();
    expect(tab.names).toEqual(['Forest', 'Islands', 'Bizim göl']);
    const lake = tab.state.items.find(({ save }) => save?.name === 'Bizim göl');
    expect(lake?.savedAt).toBe(old[0]?.savedAt);
    await tab.library.resume(lake?.id ?? 0);
    expect(tab.world).toMatchObject({ tick: 873, blaze: { burnt: 1057 } });
    tab.play(300);
    const { code } = tab;
    await tab.library.save();
    const islands = tab.state.items.find(({ save }) => save?.name === 'Islands');
    await tab.library.remove(islands?.id ?? 0);
    tab.crash();

    // What was deleted does not come back, and what was played is not replaced.
    const next = await new Tab().start();
    expect(next.state.notice).toBeNull();
    expect(next.code).toBe(code);
    await next.library.list();
    expect(next.names).toEqual(['Bizim göl', 'Forest']);
    const db = await openOld();
    expect(await db.getAll('worlds')).toEqual(old);
    db.close();
  });

  it('are not taken from another tab, but follow when it is closed', async () => {
    await installOld();
    const open = (name: string) => (id: number, _: number, database: string | undefined) =>
      Promise.resolve(database === name && id === 3 ? null : () => undefined);
    const tab = await new Tab(() => openStorage(open('minik-dunya'))).start();
    expect(tab.state).toMatchObject({ name: 'Islands', notice: { text: 'notice.elsewhere' } });
    tab.crash();
    const next = await new Tab(() => openStorage(open('none'))).start();
    expect(next.state.notice?.text).toBe('notice.copied');
    await next.library.list();
    expect(next.names.toSorted()).toEqual(['Bizim göl', 'Forest', 'Islands']);
  });

  it('come only once when two tabs start together', async () => {
    await installOld();
    const [one, two] = await Promise.all([openStorage(), openStorage()]);
    const copied = await Promise.all([one.copyPrevious(), two.copyPrevious()]);
    expect(copied.reduce((sum, { count }) => sum + count, 0)).toBe(3);
    expect(await one.all()).toHaveLength(3);
  });

  it('leave no trace where there were none', async () => {
    const tab = await new Tab().start();
    expect(tab.state).toMatchObject({ name: 'Lakeside', notice: null });
    expect((await indexedDB.databases()).map(({ name }) => name)).toEqual(['minik-dunya-2']);
  });

  it('can be tried again if something goes wrong', async () => {
    // Not a database of version 1.
    (await openDB('minik-dunya', 1)).close();
    const tab = await new Tab().start();
    expect(tab.state).toMatchObject({ name: 'Lakeside', notice: { text: 'notice.notCopied' } });
    expect(tab.state.notice?.error).toBe(true);
  });

  it('tell that a link is old', async () => {
    const { start } = JSON.parse(linksText) as { start: string };
    await installOld();
    const tab = await new Tab().start(start);
    expect(tab.state).toMatchObject({ name: 'Shared', notice: { text: 'notice.sharedOld' } });
    await tab.library.follow(await writeLink(makeSetup()), 'Shared');
    expect(tab.state.notice?.text).toBe('notice.shared');
    await tab.library.follow(start, 'Shared');
    expect(tab.state.notice?.text).toBe('notice.sharedOld');
  });
});

describe('the library', () => {
  it('goes on with the last world, exactly where it was', async () => {
    const tab = await new Tab().start();
    expect(tab.state).toMatchObject({ name: 'Lakeside', notice: null });
    tab.play(130);
    await tab.library.nameAnimal(1, ' Şeker\n');
    const { code } = tab;
    tab.play(10);
    tab.crash();

    const next = await new Tab().start();
    expect(next.code).toBe(code);
    expect(next.world?.tick).toBe(130);
    expect(next.state.names).toEqual(new Map([[1, 'Şeker']]));
    // An empty name brings the old one back.
    await next.library.nameAnimal(1, '  ');
    expect(next.state.names.size).toBe(0);
  });

  it('keeps worlds next to each other, but not those that were only looked at', async () => {
    const tab = await new Tab().start();
    tab.play(700);
    const { code } = tab;
    const id = tab.state.current?.id ?? 0;
    expect(await tab.library.begin('Forest', makeSetup({ seed: 2 }))).toBe(true);
    tab.play(5);
    expect(await tab.library.begin('Forest', makeSetup({ seed: 3 }))).toBe(true);
    await tab.library.list();
    // The first forest was gone after half a second.
    expect(tab.names).toHaveLength(2);
    tab.touched = true;
    await tab.library.begin('Lakeside', makeSetup({ seed: 4 }));
    await tab.library.list();
    expect(tab.names).toHaveLength(3);
    expect(tab.state.name).toBe('Lakeside 2');

    expect(await tab.library.resume(id)).toBe(true);
    expect(tab.code).toBe(code);
    expect(await tab.library.resume(id)).toBe(true);
    await tab.library.rename(id, 'My \u202Elake');
    expect(tab.state.name).toBe('My lake');
    await tab.library.rename(id, '   ');
    expect(tab.state.name).toBe('My lake');

    const other = tab.state.items.find((item) => item.id !== id)?.id ?? 0;
    await tab.library.rename(other, 'Other');
    expect(tab.names).toContain('Other');
    // The one on the screen cannot be deleted.
    await tab.library.remove(id);
    await tab.library.remove(other);
    expect(tab.names).toEqual(['My lake']);
    expect(await tab.library.resume(other)).toBe(false);
    expect(tab.code).toBe(code);
  });

  it('opens links and files next to the other worlds', async () => {
    const tab = await new Tab().start();
    tab.play(700);
    await tab.library.save();
    tab.crash();
    const settings = { ...DEFAULT_SETTINGS, growth: 150 };
    const link = await writeLink(makeSetup({ seed: 77, settings }));

    const next = await new Tab().start(link);
    expect(next.world).toMatchObject({ seed: 77, tick: 0, settings });
    expect(next.state).toMatchObject({ name: 'Shared', notice: { text: 'notice.shared' } });
    await next.library.follow(await writeLink(makeSetup({ seed: 78 })), 'Shared');
    expect(next.world?.seed).toBe(78);
    await next.library.follow('#something', 'Shared');
    await next.library.follow(`${link}.9`, 'Shared');
    expect(next.world?.seed).toBe(78);
    expect(next.state.notice).toEqual({ text: 'notice.broken', error: true });

    const file = JSON.stringify(toSaveData(newSave('', makeSetup({ seed: 5 }))));
    expect(await next.library.import(file, 'From a file')).toBe(true);
    expect(next.state).toMatchObject({ name: 'From a file', notice: null });
    await next.library.list();
    expect(next.names).toEqual(expect.arrayContaining(['From a file', 'Lakeside']));
  });

  it('changes nothing when a link or a file is wrong', async () => {
    const tab = await new Tab().start();
    tab.play(700);
    await tab.library.list();
    const { items } = tab.state;
    const { code } = tab;
    const data = toSaveData(newSave('X', makeSetup()));
    for (const [text, notice] of [
      ['{', 'notice.broken'],
      ['{}', 'notice.broken'],
      [JSON.stringify({ ...data, version: 9 }), 'notice.newer'],
      [JSON.stringify({ ...data, more: 'x'.repeat(4_000_000) }), 'notice.large'],
    ] as const) {
      expect(await tab.library.import(text, 'File')).toBe(false);
      expect(tab.state.notice).toEqual({ text: notice, error: true });
    }
    expect(tab.code).toBe(code);
    await tab.library.list();
    expect(tab.state.items.map(({ id, save }) => [id, save])).toEqual(
      items.map(({ id, save }) => [id, save]),
    );
    tab.crash();
    const next = await new Tab().start('#world=1.x');
    expect(next.code).toBe(code);
    expect(next.state.notice?.text).toBe('notice.broken');
  });

  it('never lets two tabs write to the same world', async () => {
    const tab = await new Tab().start();
    tab.play(700);
    await tab.library.save();
    const id = tab.state.current?.id ?? 0;
    const other = await new Tab().start();
    expect(other.state.current?.id).not.toBe(id);
    expect(other.state.notice?.text).toBe('notice.elsewhere');
    expect(await other.library.resume(id)).toBe(false);
    expect(other.state.notice?.text).toBe('notice.busy');
    await other.library.remove(id);
    await other.library.rename(id, 'Mine');
    await other.library.list();
    expect(other.names).toContain('Lakeside');
    expect(other.names).not.toContain('Mine');
  });

  it('leaves what it cannot read where it is', async () => {
    const storage = await openStorage();
    const old = { savedAt: Date.now() + 1000, kept: true, data: { format: 'x' } };
    const id = await storage.add(old);
    const tab = await new Tab().start();
    expect(tab.state.notice?.text).toBe('notice.unreadable');
    expect(tab.world).toBeDefined();
    await tab.library.list();
    expect(tab.state.items).toHaveLength(2);
    expect(tab.state.items[0]).toMatchObject({ id, save: null });
    expect(await tab.library.resume(id)).toBe(false);
    await tab.library.rename(id, 'New');
    expect(await storage.all()).toContainEqual({ ...old, id });
    await tab.library.remove(id);
    expect(tab.state.items).toHaveLength(1);
  });

  it('has room for a limited number of worlds and names', async () => {
    const storage = await openStorage();
    const data = toSaveData(newSave('Old', makeSetup()));
    for (let i = 0; i < MAX_WORLDS; i++) await storage.add({ savedAt: i, kept: true, data });
    const tab = await new Tab().start();
    expect(tab.state.name).toBe('Old');
    const { current } = tab.state;
    expect(await tab.library.begin('New', makeSetup())).toBe(false);
    expect(tab.state.notice?.text).toBe('notice.full');
    expect(tab.state.current).toBe(current);
    await tab.library.follow(await writeLink(makeSetup()), 'Shared');
    expect(tab.state.current).toBe(current);
    tab.crash();
    const next = await new Tab().start(await writeLink(makeSetup()));
    expect(next.state).toMatchObject({ name: 'Old', notice: { text: 'notice.full' } });

    const naming = Array.from({ length: MAX_NAMES + 5 }, (_, id) =>
      next.library.nameAnimal(id + 1, 'Bal'),
    );
    await Promise.all(naming);
    expect(next.state.names.size).toBe(MAX_NAMES);
    expect(next.state.names.has(5)).toBe(false);
  });

  it('works without a database, and says so', async () => {
    const tab = await new Tab(() => Promise.reject(new Error('Not allowed'))).start();
    expect(tab.state).toMatchObject({ current: { id: null }, notice: { error: true } });
    expect(tab.state.notice?.text).toBe('notice.unavailable');
    tab.play(20);
    await tab.library.list();
    // It can still be downloaded.
    expect(tab.state.items).toMatchObject([{ id: null, save: { world: { tick: 20 } } }]);
    expect(await tab.library.begin('Forest', makeSetup())).toBe(true);
    expect(tab.state.name).toBe('Forest');
  });

  it('lists the open world as it is now, even if the browser only has an old one', async () => {
    const storage = await openStorage();
    let full = false;
    const tab = await new Tab(() =>
      Promise.resolve({
        ...storage,
        put: (row) => (full ? Promise.reject(new Error('Full')) : storage.put(row)),
      }),
    ).start();
    tab.play(300);
    await tab.library.list();
    const [before] = tab.state.items;
    full = true;
    tab.play(50);
    await tab.library.nameAnimal(1, 'Bal');
    await tab.library.rename(tab.state.current?.id ?? 0, 'New name');

    expect(tab.state.notice?.text).toBe('notice.unsaved');
    const [now, ...others] = tab.state.items;
    expect(others).toEqual([]);
    expect(now).toMatchObject({ id: before?.id, savedAt: before?.savedAt });
    expect(now?.save).toMatchObject({ name: 'New name', names: new Map([[1, 'Bal']]) });
    expect(now?.save && fingerprint(restoreWorld(now.save.world))).toBe(tab.code);
    // The browser still has the old one, which can be read.
    expect((await storage.all())[0]).toMatchObject({ data: { world: { tick: 300 } } });
    // What is downloaded can be opened again.
    const file = JSON.stringify(now?.save && toSaveData(now.save));
    full = false;
    expect(await tab.library.import(file, 'File')).toBe(true);
    expect(tab.world?.tick).toBe(350);
  });

  it('makes room by leaving a world that was only looked at', async () => {
    const storage = await openStorage();
    const data = toSaveData(newSave('Old', makeSetup()));
    for (let i = 0; i < MAX_WORLDS - 1; i++) await storage.add({ savedAt: i, kept: true, data });
    const tab = await new Tab().start(await writeLink(makeSetup()));
    expect(await tab.library.begin('A', makeSetup())).toBe(true);
    expect(await storage.all()).toHaveLength(MAX_WORLDS);
    tab.play(250);
    expect(await tab.library.begin('B', makeSetup())).toBe(false);
    expect(tab.state).toMatchObject({ name: 'A', notice: { text: 'notice.full' } });
  });

  it('says when a world cannot be saved, and when it can again', async () => {
    const storage = await openStorage();
    let full = false;
    const tab = await new Tab(() =>
      Promise.resolve({
        ...storage,
        put: (row) => (full ? Promise.reject(new Error('Full')) : storage.put(row)),
      }),
    ).start();
    full = true;
    await tab.library.save();
    expect(tab.state.notice).toEqual({ text: 'notice.unsaved', error: true });
    full = false;
    await tab.library.save();
    expect(tab.state.notice).toBeNull();
    const save = await tab.library.capture();
    expect(save?.name).toBe('Lakeside');
  });
});

describe('leaving for the shared world', () => {
  it('saves the world first, and comes back to it', async () => {
    const tab = await new Tab().start();
    tab.play(50);
    const { code } = tab;
    await tab.library.close();
    expect(tab.state.current).toBeNull();
    // Another tab can have it meanwhile.
    expect(held.size).toBe(0);
    await tab.start();
    expect(tab.code).toBe(code);
    expect(tab.names).toEqual(['Lakeside']);
  });

  it('opens a link on the way back, and keeps the world from before', async () => {
    const tab = await new Tab().start();
    tab.play(20);
    await tab.library.close();
    await tab.start(await writeLink(makeSetup()));
    expect(tab.state.name).toBe('Shared');
    await tab.library.list();
    expect(tab.names).toContain('Lakeside');
  });

  it('does not lose a world that the browser cannot keep', async () => {
    const tab = await new Tab(() => Promise.reject(new Error('blocked'))).start();
    tab.play(50);
    const { code } = tab;
    await tab.library.close();
    expect(tab.state.current).toBeNull();
    await tab.start();
    expect(tab.code).toBe(code);
    expect(tab.state.name).toBe('Lakeside');
  });

  it('can be asked for twice', async () => {
    const tab = await new Tab().start();
    await Promise.all([tab.library.close(), tab.library.close()]);
    expect(tab.state.current).toBeNull();
    expect(held.size).toBe(0);
  });
});
