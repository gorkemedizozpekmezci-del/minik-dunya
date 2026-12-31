import type { BedName } from './beds.ts';
import type { Call, Level, Mix } from './mixer.ts';
import { RATE } from './synth.ts';
import type { VoiceName } from './voices.ts';

/** What was made for the orchestra to play. Until something is ready, it is not heard. */
export interface Samples {
  /** The same sound for the left and the right ear, but not at the same time. */
  beds: Map<BedName, readonly [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]>;
  voices: Map<VoiceName, readonly Float32Array<ArrayBuffer>[]>;
}

/** No more calls than this at the same time. With the six other sounds, these are 14. */
export const MAX_CALLS = 8;

/** Whatever is played, it is never louder than this. The loudest that there is would be 1. */
export const CEILING = 0.5;

/** A change is almost complete after three times as many seconds. */
const BED_GLIDE = 0.4;
const VOLUME_GLIDE = 0.15;
/** Seconds until the sound is gone after `setVolume(0)`. */
export const FADE_OUT = 1;
/** Seconds until something that is not heard anymore is taken away. */
const LINGER = 3;
const SILENT = 0.002;

interface Bed {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
  loud: number;
  side: number;
  /** When it became silent. */
  silentSince: number;
}

/** Bends everything that is too loud, so that it never goes over the ceiling. */
function createCurve(): Float32Array<ArrayBuffer> {
  return new Float32Array(1025).map((_, index) => CEILING * Math.tanh((index / 512 - 1) * 2));
}

/**
 * Plays what the mixer decides: at most six sounds that go on and eight calls. All of them go through
 * a limiter. Works with any kind of audio context, so that it can also be measured.
 */
export class Orchestra {
  private readonly input: GainNode;
  private readonly wind: BiquadFilterNode;
  private readonly volume: GainNode;
  private readonly beds = new Map<BedName, Bed>();
  private readonly calls = new Map<AudioBufferSourceNode, readonly AudioNode[]>();
  private readonly buffers = new Map<Float32Array, AudioBuffer>();

  constructor(
    private readonly context: BaseAudioContext,
    private readonly samples: Samples,
  ) {
    this.input = context.createGain();
    this.wind = context.createBiquadFilter();
    this.wind.type = 'lowpass';
    this.wind.Q.value = 0.3;
    this.wind.connect(this.input);
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -20;
    limiter.knee.value = 12;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.3;
    // Browsers make up for what a limiter takes away. That would make everything louder.
    const lower = context.createGain();
    lower.gain.value = 0.5;
    const ceiling = context.createWaveShaper();
    ceiling.curve = createCurve();
    this.volume = context.createGain();
    this.volume.gain.value = 0;
    this.input.connect(limiter).connect(lower).connect(ceiling).connect(this.volume);
    this.volume.connect(context.destination);
  }

  /** How many sounds there are now. */
  get playing(): number {
    return this.beds.size + this.calls.size;
  }

  /** From 0 to 1. It gets there within a moment, never at once. */
  setVolume(volume: number): void {
    this.volume.gain.setTargetAtTime(volume, this.context.currentTime, VOLUME_GLIDE);
  }

  play({ beds, tone, calls }: Mix): void {
    const now = this.context.currentTime;
    this.wind.frequency.setTargetAtTime(tone, now, BED_GLIDE);
    for (const [name, level] of Object.entries(beds)) this.playBed(name as BedName, level, now);
    for (const call of calls) this.playCall(call, now);
  }

  private playBed(name: BedName, { loud, side }: Level, now: number): void {
    const bed = this.beds.get(name) ?? (loud > SILENT ? this.startBed(name, side) : undefined);
    if (!bed) return;
    if (loud > SILENT) bed.silentSince = Infinity;
    else if (bed.silentSince === Infinity) bed.silentSince = now;
    if (now - bed.silentSince > LINGER) {
      this.beds.delete(name);
      release(bed.source, bed.gain, bed.panner);
      return;
    }
    if (loud !== bed.loud) bed.gain.gain.setTargetAtTime(loud, now, BED_GLIDE);
    if (side !== bed.side) bed.panner.pan.setTargetAtTime(side, now, BED_GLIDE);
    Object.assign(bed, { loud, side });
  }

  private startBed(name: BedName, side: number): Bed | undefined {
    const sound = this.samples.beds.get(name);
    if (!sound) return undefined;
    const { source, gain, panner } = this.create(sound, side);
    source.loop = true;
    panner.connect(name === 'wind' ? this.wind : this.input);
    source.start();
    const bed = { source, gain, panner, loud: 0, side, silentSince: Infinity };
    this.beds.set(name, bed);
    return bed;
  }

  /** The way that all sounds take: the source, how loud it is, and where it is. */
  private create(channels: readonly Float32Array<ArrayBuffer>[], side: number) {
    const { context, buffers } = this;
    const [first] = channels;
    if (!first) throw new Error('There is no sound');
    const buffer = buffers.get(first) ?? context.createBuffer(channels.length, first.length, RATE);
    if (!buffers.has(first)) {
      channels.forEach((samples, channel) => {
        buffer.copyToChannel(samples, channel);
      });
      buffers.set(first, buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = 0;
    const panner = context.createStereoPanner();
    panner.pan.value = side;
    source.connect(gain).connect(panner);
    return { source, gain, panner };
  }

  private playCall({ voice, variant, loud, side, delay, rate }: Call, now: number): void {
    const sound = this.samples.voices.get(voice)?.[variant];
    if (!sound || loud <= SILENT || this.calls.size >= MAX_CALLS) return;
    const { source, gain, panner } = this.create([sound], side);
    // The sound itself comes and goes slowly.
    gain.gain.value = loud;
    source.playbackRate.value = rate;
    panner.connect(this.input);
    this.calls.set(source, [gain, panner]);
    source.onended = () => {
      this.calls.delete(source);
      release(source, gain, panner);
    };
    source.start(now + delay);
  }

  /** Ends everything at once. Only for when nothing is heard anyway. */
  clear(): void {
    for (const { source, gain, panner } of this.beds.values()) release(source, gain, panner);
    this.beds.clear();
    for (const [source, nodes] of this.calls) release(source, ...nodes);
    this.calls.clear();
  }
}

/** Without this, a browser would keep what is still connected. */
function release(source: AudioBufferSourceNode, ...nodes: AudioNode[]): void {
  source.onended = null;
  source.stop();
  for (const node of [source, ...nodes]) node.disconnect();
}
