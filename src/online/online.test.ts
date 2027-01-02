import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { animalCount, canUndo, frameTick } from '../live/frame.ts';
import { DEFAULT_SETTINGS, Terrain, type Action } from '../sim/index.ts';
import { animals, at } from '../sim/testing.ts';
import { MAX_CELLS, MAX_PLACES, writeFromKeeper } from '../together/protocol.ts';
import type { VisitorNote } from '../together/notes.ts';
import { makeKeeper } from '../together/testing.ts';
import { HIDDEN_TIME, VisitHost } from './host.ts';
import { Line, MAX_SILENCE, type Wire } from './line.ts';
import type { Sketch } from '../live/protocol.ts';
import type { VisitNews } from './protocol.ts';
import { NO_WAIT, type Patience } from './patience.ts';
import { StrokeCollector } from './stroke.ts';

/** Lets everything happen that does not wait for a clock. The clock itself stands still here. */
const turn = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

class FakeWire implements Wire {
  readonly sent: string[] = [];
  isClosed = false;
  onopen: Wire['onopen'] = null;
  onmessage: Wire['onmessage'] = null;
  onclose: Wire['onclose'] = null;

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.isClosed = true;
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a line', () => {
  const makeLine = (random = () => 0) => {
    const wires: FakeWire[] = [];
    const heard: unknown[] = [];
    let lost = 0;
    const line = new Line(
      () => {
        const wire = new FakeWire();
        wires.push(wire);
        return wire;
      },
      {
        open: () => (data) => heard.push(data),
        lost: () => {
          lost++;
        },
      },
      random,
    );
    line.start();
    return { line, wires, heard, lost: () => lost };
  };

  it('comes back by itself, after longer and longer pauses', () => {
    const { wires, lost } = makeLine();
    const pauses = Array.from({ length: 9 }, () => {
      const before = wires.length;
      wires.at(-1)?.onclose?.();
      const start = Date.now();
      while (wires.length === before) vi.advanceTimersByTime(500);
      return (Date.now() - start) / 1000;
    });
    expect(pauses).toEqual([1, 2, 4, 8, 16, 32, 60, 60, 60]);
    expect(lost()).toBe(9);
    // Whoever was there for a while begins with a short pause again.
    wires.at(-1)?.onopen?.();
    vi.advanceTimersByTime(29_000);
    wires.at(-1)?.onmessage?.({ data: 'still there' });
    vi.advanceTimersByTime(2000);
    wires.at(-1)?.onclose?.();
    vi.advanceTimersByTime(1000);
    expect(wires).toHaveLength(11);
  });

  it('does not come back at the same moment as all others', () => {
    const { wires } = makeLine(() => 0.99);
    wires[0]?.onclose?.();
    vi.advanceTimersByTime(1290);
    expect(wires).toHaveLength(1);
    vi.advanceTimersByTime(10);
    expect(wires).toHaveLength(2);
  });

  it('notices that nobody is there any more', () => {
    const { wires, heard, lost } = makeLine();
    wires[0]?.onopen?.();
    vi.advanceTimersByTime(MAX_SILENCE - 1);
    wires[0]?.onmessage?.({ data: 'here' });
    vi.advanceTimersByTime(MAX_SILENCE - 1);
    expect(lost()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(lost()).toBe(1);
    expect(wires[0]?.isClosed).toBe(true);
    expect(heard).toEqual(['here']);
  });

  it('stays away when it was stopped', () => {
    const { line, wires, lost } = makeLine();
    wires[0]?.onclose?.();
    line.stop();
    vi.advanceTimersByTime(600_000);
    expect(wires).toHaveLength(1);
    expect(lost()).toBe(1);
  });

  it('goes on trying when it cannot even be made', () => {
    let tries = 0;
    const line = new Line(
      () => {
        tries++;
        throw new Error('no such address');
      },
      { open: () => () => undefined, lost: () => undefined },
      () => 0,
    );
    line.start();
    vi.advanceTimersByTime(7000);
    expect(tries).toBe(4);
  });
});

describe('a stroke for a shared world', () => {
  const map = { width: 64, height: 40 };
  const collect = (brush: Extract<Action, { kind: 'brush' }>['brush'], size: 0 | 1 | 3) =>
    new StrokeCollector(map, { kind: 'brush', brush, size, stroke: 1, places: [] });
  const line = (length: number) =>
    Array.from({ length }, (_, i) => at(4 + (i % 50), 5 + Math.trunc(i / 50) * 8));

  it('takes as much as is allowed at once, and tells that there was more', () => {
    for (const [brush, size, most] of [
      ['water', 0, MAX_PLACES],
      ['deer', 1, 5],
      ['fire', 1, 3],
    ] as const) {
      const stroke = collect(brush, size);
      stroke.add(line(most));
      expect(stroke.isCut).toBe(false);
      stroke.add(line(100));
      expect(stroke.isCut).toBe(true);
      const { wish } = stroke;
      expect(wish.kind === 'brush' && [wish.places.length, wish.size]).toEqual([most, 0]);
    }
    const wide = collect('sand', 3);
    wide.add(line(200));
    const { wish } = wide;
    if (wish.kind !== 'brush') throw new Error('not a stroke');
    expect(wide.isCut).toBe(true);
    expect(wish.size).toBe(3);
    // All of it is allowed, and not much more would be.
    expect(wish.places.length * 7).toBeLessThanOrEqual(MAX_CELLS);
    expect(wish.places.length * 7).toBeGreaterThan(MAX_CELLS - 40);
  });

  it('does not count places twice', () => {
    const stroke = collect('tree', 1);
    stroke.add([at(5, 5), at(5, 5), at(6, 5), at(5, 5)]);
    const { wish } = stroke;
    expect(wish.kind === 'brush' && wish.places).toEqual([at(5, 5), at(6, 5)]);
  });
});

describe('a visit', () => {
  /** A page and a keeper, without a network between them. */
  const makeVisit = async () => {
    const made = makeKeeper({ animals: animals({ rabbit: 20, deer: 5 }) });
    const { keeper, said } = made;
    const wires: FakeWire[] = [];
    const frames: Int32Array<ArrayBuffer>[] = [];
    const news: VisitNews[] = [];
    /** What can be seen of the strokes on their way, and how many frames came before. */
    const previews: { sketches: readonly Sketch[]; after: number }[] = [];
    const latest: { notes: readonly VisitorNote[]; patience: Patience; name: string } = {
      notes: [],
      patience: NO_WAIT,
      name: '',
    };
    let sizes = 0;
    const host = new VisitHost(
      (message) => {
        if (message.type === 'news') {
          const { news: one } = message;
          if (one.kind === 'notes') latest.notes = one.notes;
          else if (one.kind === 'patience') latest.patience = one.patience;
          else if (one.kind === 'name') latest.name = one.name;
          else news.push(one);
        } else if (message.type === 'sketches')
          previews.push({ sketches: message.sketches, after: frames.length });
        else if (message.type === 'frame') frames.push(message.frame);
        else if (message.type === 'world') sizes++;
      },
      () => {
        const wire = new FakeWire();
        wires.push(wire);
        return wire;
      },
      () => 0,
    );
    host.receive({ type: 'visit', address: 'ws://test', name: 'Ada' });
    host.receive({ type: 'speed', speed: 1 });
    let who = 0;
    /** Carries all that was said, and lets time pass. */
    const pass = async (milliseconds: number) => {
      for (let passed = 0; passed < milliseconds; passed += 50) {
        vi.advanceTimersByTime(50);
        keeper.advance(performance.now());
        if (Math.round(performance.now()) % 2000 < 50) keeper.beat(performance.now());
        await carry();
      }
    };
    const carry = async () => {
      const wire = wires.at(-1);
      for (const data of wire?.sent.splice(0) ?? []) keeper.receive(who, data, performance.now());
      for (const { to, message } of said.splice(0)) {
        if (to !== who) continue;
        const data = await writeFromKeeper(message);
        wire?.onmessage?.({ data: typeof data === 'string' ? data : data.slice().buffer });
        if (message.type === 'welcome') {
          const before = news.length;
          while (news.length === before) await turn();
        }
      }
      for (let i = 0; i < 4; i++) await turn();
    };
    const arrive = async () => {
      who = keeper.join('home', performance.now()) as number;
      wires.at(-1)?.onopen?.();
      await carry();
    };
    await arrive();
    const act = (action: Action) => {
      host.receive({ type: 'act', action });
    };
    return {
      ...made,
      host,
      wires,
      frames,
      news,
      previews,
      latest,
      act,
      pass,
      arrive,
      sizes: () => sizes,
      paint: (stroke: number, ...places: number[]) => {
        act({ kind: 'brush', brush: 'rock', size: 0, stroke, places });
      },
      kinds: () =>
        news
          .splice(0)
          .filter(({ kind }) => kind !== 'people')
          .map((one) =>
            one.kind === 'connection'
              ? one.connection.phase
              : one.kind === 'refused'
                ? `refused ${one.reason}`
                : one.kind === 'paused'
                  ? `paused ${one.isPaused}`
                  : one.kind,
          ),
    };
  };

  it('shows the world as it goes on, and sends a stroke when the brush is lifted', async () => {
    const { host, frames, kinds, pass, paint, keeper, wires, sizes } = await makeVisit();
    expect(kinds()).toEqual(['connecting', 'paused false', 'here']);
    await pass(2000);
    expect(sizes()).toBe(1);
    expect(frames.length).toBeGreaterThan(10);
    // Nothing was done yet, so the page is where the keeper is, or a moment before.
    expect(animalCount(frames.at(-1) as Int32Array)).toBe(keeper.save(0).world.animals.length);
    const ticks = frames.map(frameTick);
    expect(ticks).toEqual(ticks.toSorted((a, b) => a - b));
    expect(canUndo(frames.at(-1) as Int32Array)).toBe(false);

    paint(1, 5, 6);
    paint(1, 7);
    expect(wires[0]?.sent).toEqual([]);
    host.receive({ type: 'lift' });
    expect(wires[0]?.sent).toHaveLength(1);
    await pass(1500);
    expect(kinds()).toEqual(['done']);
    const ground = () => [5, 6, 7].map((place) => keeper.save(0).world.terrain[place]);
    expect(ground()).toEqual(Array(3).fill(Terrain.rock));
    expect(canUndo(frames.at(-1) as Int32Array)).toBe(true);
    host.receive({ type: 'act', action: { kind: 'undo' } });
    await pass(1500);
    expect(ground()).not.toContain(Terrain.rock);
    expect(canUndo(frames.at(-1) as Int32Array)).toBe(false);
  });

  it('tells why something did not happen', async () => {
    const { host, act, kinds, pass, paint, news, wires } = await makeVisit();
    await pass(300);
    kinds();
    act({ kind: 'weather', weather: 'clear' });
    // The page knows that by itself, so this one is not even sent.
    act({ kind: 'disaster', disaster: 'quake', at: 5 });
    expect(wires[0]?.sent).toHaveLength(1);
    await pass(100);
    expect(news.find((one) => one.kind === 'refused' && one.wait > 50)).toBeDefined();
    expect(kinds()).toEqual(['refused soon', 'refused nothing']);
    paint(1, ...Array.from({ length: 60 }, (_, i) => i));
    host.receive({ type: 'lift' });
    await pass(100);
    expect(kinds()).toEqual(['refused long', 'done']);
    // The settings belong to all.
    act({ kind: 'settings', settings: DEFAULT_SETTINGS });
    await pass(100);
    expect(kinds()).toEqual([]);
  });

  it('shows a stroke at once, until the real one takes its place', async () => {
    const { host, pass, paint, previews, frames, keeper } = await makeVisit();
    await pass(500);
    previews.length = 0;
    paint(1, 5, 6);
    paint(1, 7);
    expect(previews.map(({ sketches }) => sketches[0]?.cells)).toEqual([
      [5, 6],
      [5, 6, 7],
    ]);
    host.receive({ type: 'lift' });
    // A second one begins before there is an answer.
    paint(2, 9);
    expect(previews.at(-1)?.sketches).toEqual([
      { brush: 'rock', cells: [5, 6, 7] },
      { brush: 'rock', cells: [9] },
    ]);
    const before = frames.length;
    await pass(1500);
    const { sketches, after } = previews.at(-1) ?? {};
    expect(sketches).toEqual([{ brush: 'rock', cells: [9] }]);
    // Never before the frame that shows the real one.
    const { tick, seq } = keeper.save(0).notes.at(-1) ?? { tick: Infinity, seq: 0 };
    expect(seq).toBe(1);
    expect(after).toBeGreaterThan(before);
    expect(frames[(after ?? 0) - 1]?.[0]).toBeGreaterThan(tick);
    expect(keeper.save(0).world.terrain[5]).toBe(Terrain.rock);
    host.receive({ type: 'lift' });
    await pass(1500);
    expect(previews.at(-1)?.sketches).toEqual([]);
  });

  it('takes a stroke away again when it is refused or nobody can answer', async () => {
    const { host, act, pass, paint, previews, kinds, wires } = await makeVisit();
    await pass(300);
    paint(1, 5);
    host.receive({ type: 'lift' });
    await pass(1500);
    kinds();
    // There is rock already.
    paint(2, 5);
    host.receive({ type: 'lift' });
    expect(previews.at(-1)?.sketches).toHaveLength(1);
    await pass(100);
    expect(kinds()).toEqual(['refused nothing']);
    expect(previews.at(-1)?.sketches).toEqual([]);
    // What the page can tell by itself goes at once.
    act({ kind: 'brush', brush: 'fire', size: 0, stroke: 3, places: [60] });
    host.receive({ type: 'lift' });
    expect(kinds()).toEqual(['refused soon']);
    expect(previews.at(-1)?.sketches).toEqual([]);
    paint(4, 8);
    host.receive({ type: 'lift' });
    paint(5, 9);
    expect(previews.at(-1)?.sketches).toHaveLength(2);
    wires[0]?.onclose?.();
    expect(previews.at(-1)?.sketches).toEqual([]);
    host.receive({ type: 'lift' });
    expect(kinds()).toEqual(['lost']);
  });

  it('tells who has done what, and forgets what was taken back', async () => {
    const { host, act, pass, paint, frames, latest, enter, wish, said } = await makeVisit();
    expect(latest.name).toBe('Ada');
    await pass(300);
    paint(1, 5, 6);
    host.receive({ type: 'lift' });
    const other = enter('Mert', performance.now());
    wish(other, { kind: 'weather', weather: 'rain' }, performance.now());
    expect(said.length).toBeGreaterThan(0);
    await pass(300);
    expect(latest.notes.map(({ name, doing }) => `${name} ${doing.kind}`).sort()).toEqual([
      'Ada brush',
      'Mert weather',
    ]);
    // Another wish in between does not change that.
    act({ kind: 'weather', weather: 'clear' });
    await pass(46_000);
    act({ kind: 'weather', weather: 'snow' });
    await pass(1500);
    expect(latest.notes.at(-1)).toMatchObject({ name: 'Ada', doing: { weather: 'snow' } });
    expect(canUndo(frames.at(-1) as Int32Array)).toBe(true);
    act({ kind: 'undo' });
    await pass(1500);
    expect(canUndo(frames.at(-1) as Int32Array)).toBe(false);
    expect(latest.notes.map(({ name, doing }) => `${name} ${doing.kind}`)).toEqual([
      'Mert weather',
      'Ada weather',
    ]);
  });

  it('knows how long to wait, without asking', async () => {
    const { act, pass, latest, wires } = await makeVisit();
    await pass(300);
    expect(latest.patience).toEqual({ weather: 0, disaster: 60, calm: 0 });
    act({ kind: 'weather', weather: 'rain' });
    await pass(1000);
    const { weather, disaster } = latest.patience;
    expect(weather).toBeGreaterThanOrEqual(43);
    expect(weather).toBeLessThanOrEqual(45);
    expect(disaster).toBe(59);
    act({ kind: 'weather', weather: 'snow' });
    act({ kind: 'weather', weather: 'drought' });
    expect(wires[0]?.sent).toEqual([]);
    await pass(59_000);
    expect(latest.patience).toEqual(NO_WAIT);
    act({ kind: 'disaster', disaster: 'flood', at: 0 });
    await pass(1000);
    expect(latest.patience.calm).toBeGreaterThan(17);
    expect(latest.patience.disaster).toBeGreaterThan(15 * 60 - 3);
  });

  it('keeps its name when it comes back before the old connection is gone', async () => {
    const { wires, pass, arrive, latest, keeper } = await makeVisit();
    await pass(300);
    wires[0]?.onclose?.();
    await pass(1100);
    await arrive();
    expect(latest.name).toBe('Ada');
    expect(keeper.people).toBe(1);
  });

  it('can be frozen, but still shows what comes of a stroke', async () => {
    const { host, frames, pass, paint } = await makeVisit();
    await pass(1000);
    host.receive({ type: 'speed', speed: 0 });
    const before = frames.length;
    await pass(1000);
    expect(frames).toHaveLength(before);
    paint(1, 5);
    host.receive({ type: 'lift' });
    await pass(1500);
    expect(frames).toHaveLength(before + 1);
    host.receive({ type: 'speed', speed: 1 });
    await pass(200);
    expect(frames.length).toBeGreaterThan(before + 1);
  });

  it('comes back after the connection was lost, on the same map', async () => {
    const { wires, kinds, pass, paint, host, arrive, sizes, frames } = await makeVisit();
    await pass(500);
    kinds();
    wires[0]?.onclose?.();
    expect(kinds()).toEqual(['lost']);
    paint(1, 5);
    host.receive({ type: 'lift' });
    expect(kinds()).toEqual(['refused offline']);
    await pass(1100);
    expect(wires).toHaveLength(2);
    await arrive();
    expect(kinds()).toEqual(['paused false', 'here']);
    const before = frames.length;
    await pass(1000);
    expect(frames.length).toBeGreaterThan(before);
    expect(sizes()).toBe(1);
  });

  it('leaves after nobody has looked for five minutes, and comes back', async () => {
    const { host, wires, kinds, arrive } = await makeVisit();
    kinds();
    host.receive({ type: 'hidden', isHidden: true });
    vi.advanceTimersByTime(60_000);
    host.receive({ type: 'hidden', isHidden: false });
    wires.at(-1)?.onopen?.();
    kinds();
    host.receive({ type: 'hidden', isHidden: true });
    vi.advanceTimersByTime(HIDDEN_TIME);
    expect(kinds().at(-1)).toBe('away');
    const { length } = wires;
    expect(wires.at(-1)?.isClosed).toBe(true);
    vi.advanceTimersByTime(HIDDEN_TIME);
    expect(wires).toHaveLength(length);
    host.receive({ type: 'hidden', isHidden: false });
    expect(wires).toHaveLength(length + 1);
    await arrive();
    expect(kinds()).toContain('here');
  });

  it('does not come back by itself when it was told to go', async () => {
    const { keeper, host, wires, news, pass, kinds } = await makeVisit();
    await pass(100);
    kinds();
    keeper.limit('closed', performance.now());
    await pass(50);
    expect(news.at(-1)).toEqual({
      kind: 'connection',
      connection: { phase: 'over', reason: 'quota' },
    });
    vi.advanceTimersByTime(HIDDEN_TIME * 3);
    expect(wires).toHaveLength(1);
    expect(wires[0]?.isClosed).toBe(true);
    host.receive({ type: 'retry' });
    expect(wires).toHaveLength(2);
  });
});
