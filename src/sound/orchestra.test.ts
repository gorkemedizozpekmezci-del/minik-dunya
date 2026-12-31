import { describe, expect, it } from 'vitest';
import { BED_NAMES } from './beds.ts';
import type { Call, Mix } from './mixer.ts';
import { CEILING, MAX_CALLS, Orchestra, type Samples } from './orchestra.ts';
import { VOICE_NAMES } from './voices.ts';

/** Just enough of an audio context to see what is connected, what plays and how it changes. */
function createContext() {
  const context = { currentTime: 0, destination: createNode() };
  const nodes = new Set<unknown>();
  const sources = new Set<{ onended: (() => void) | null; start: number; stopped: boolean }>();
  const curves: Float32Array[] = [];

  function createParam() {
    return {
      value: 0,
      changes: [] as { target: number; glide: number }[],
      setTargetAtTime(target: number, _start: number, glide: number) {
        this.changes.push({ target, glide });
      },
    };
  }
  function createNode(more: object = {}) {
    // Not a copy, which would lose the setters.
    const node = Object.assign(more, {
      connect(other: unknown) {
        nodes.add(node);
        return other;
      },
      disconnect() {
        nodes.delete(node);
      },
    });
    return node;
  }
  const gains: ReturnType<typeof createParam>[] = [];
  const create = {
    createGain: () => {
      const gain = createParam();
      gains.push(gain);
      return createNode({ gain });
    },
    createBiquadFilter: () => createNode({ frequency: createParam(), Q: createParam() }),
    createStereoPanner: () => createNode({ pan: createParam() }),
    createDynamicsCompressor: () =>
      createNode(
        Object.fromEntries(
          ['threshold', 'knee', 'ratio', 'attack', 'release'].map((name) => [name, createParam()]),
        ),
      ),
    createWaveShaper: () =>
      createNode({
        set curve(curve: Float32Array) {
          curves.push(curve);
        },
      }),
    createBuffer: () => ({ copyToChannel: () => undefined }),
    createBufferSource: () => {
      const source = createNode({
        playbackRate: createParam(),
        onended: null,
        start(at = 0) {
          sources.add(Object.assign(this, { start: at, stopped: false }) as never);
        },
        stop() {
          sources.delete(this as never);
        },
      });
      return source;
    },
  };
  return { context: Object.assign(context, create), nodes, sources, gains, curves };
}

const sound = () => new Float32Array(10);
const samples: Samples = {
  beds: new Map(BED_NAMES.map((name) => [name, [sound(), sound()]])),
  voices: new Map(VOICE_NAMES.map((name) => [name, [sound(), sound()]])),
};
const mix = (loud: number, calls: Call[] = []): Mix => ({
  beds: Object.fromEntries(BED_NAMES.map((name) => [name, { loud, side: 0 }])) as Mix['beds'],
  tone: 500,
  calls,
});
const call: Call = { voice: 'owl', variant: 0, loud: 0.2, side: 0, delay: 0, rate: 1 };

function create(from = samples) {
  const fake = createContext();
  const orchestra = new Orchestra(fake.context as unknown as BaseAudioContext, from);
  return { ...fake, orchestra, idle: fake.nodes.size };
}

describe('the orchestra', () => {
  it('never plays more than 14 sounds at once', () => {
    const { orchestra, sources } = create();
    for (let round = 0; round < 5; round++) orchestra.play(mix(0.3, Array<Call>(5).fill(call)));
    expect(MAX_CALLS + BED_NAMES.length).toBe(14);
    expect(orchestra.playing).toBe(14);
    expect(sources.size).toBe(14);
  });

  it('takes away what has ended', () => {
    const { orchestra, sources, nodes, idle } = create();
    orchestra.play(mix(0, [call, call]));
    expect(orchestra.playing).toBe(2);
    for (const source of [...sources]) source.onended?.();
    expect(orchestra.playing).toBe(0);
    expect(nodes.size).toBe(idle);
  });

  it('takes away what has been silent for a while, but not at once', () => {
    const { orchestra, context, nodes, idle } = create();
    orchestra.play(mix(0.3));
    expect(orchestra.playing).toBe(BED_NAMES.length);
    orchestra.play(mix(0));
    context.currentTime = 2;
    orchestra.play(mix(0));
    expect(orchestra.playing).toBe(BED_NAMES.length);
    // It comes back in time.
    orchestra.play(mix(0.3));
    context.currentTime = 4;
    orchestra.play(mix(0));
    expect(orchestra.playing).toBe(BED_NAMES.length);
    context.currentTime = 8;
    orchestra.play(mix(0));
    expect(orchestra.playing).toBe(0);
    expect(nodes.size).toBe(idle);
  });

  it('can be cleared', () => {
    const { orchestra, nodes, sources, idle } = create();
    orchestra.play(mix(0.3, [call]));
    orchestra.clear();
    expect(orchestra.playing).toBe(0);
    expect(sources.size).toBe(0);
    expect(nodes.size).toBe(idle);
  });

  it('never changes how loud something is at once', () => {
    const { orchestra, gains } = create();
    orchestra.setVolume(1);
    orchestra.play(mix(0.3));
    orchestra.play(mix(0.1));
    orchestra.setVolume(0);
    const changes = gains.flatMap(({ changes }) => changes);
    expect(changes).toHaveLength(2 + 2 * BED_NAMES.length);
    // After twice this time, 14 % of the way are still left.
    expect(changes.every(({ glide }) => glide * 2 >= 0.3)).toBe(true);
    // Until the first of these changes, nothing is heard. The middle one only makes it quieter.
    expect(gains.every(({ value }) => [0, 0.5].includes(value))).toBe(true);
  });

  it('has a ceiling, whatever comes', () => {
    const { curves } = create();
    const [curve] = curves;
    expect(curve?.every((value) => Math.abs(value) < CEILING)).toBe(true);
    // In the middle, it does nothing to a sound.
    expect(curve?.[512]).toBe(0);
    expect((curve?.[522] ?? 0) / (10 / 512)).toBeCloseTo(1, 2);
  });

  it('waits for what has not been made yet', () => {
    const { orchestra } = create({ beds: new Map(), voices: new Map() });
    orchestra.play(mix(0.3, [call]));
    expect(orchestra.playing).toBe(0);
  });
});
