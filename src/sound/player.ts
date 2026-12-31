import type { Surroundings } from '../view/surroundings.ts';
import type { BedName } from './beds.ts';
import { Mixer } from './mixer.ts';
import { FADE_OUT, Orchestra, type Samples } from './orchestra.ts';
import type { VoiceName } from './voices.ts';

/** What comes from the worker. */
export type Made =
  | {
      kind: 'bed';
      name: BedName;
      sound: readonly [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
    }
  | { kind: 'voice'; name: VoiceName; sounds: readonly Float32Array<ArrayBuffer>[] };

/** `broken` if this browser cannot play anything. */
export type SoundStatus = 'off' | 'on' | 'broken';

/** Milliseconds between two looks at the map. */
const PAUSE = 250;

/** The ear is not a ruler: half as loud needs much less than half. */
export const loudnessOf = (percent: number) => (percent / 100) ** 2;

/**
 * Switches the sound on and off, and keeps the browser from playing when nobody listens. There is only
 * an audio context while the sound is on.
 */
export class Player {
  private status: SoundStatus = 'off';
  private context: AudioContext | undefined;
  private orchestra: Orchestra | undefined;
  private readonly samples: Samples = { beds: new Map(), voices: new Map() };
  private forge: Worker | undefined;
  private readonly mixer = new Mixer(Math.random);
  private volume = 0;
  private active = false;
  private source: () => Surroundings | null = () => null;
  private looking: ReturnType<typeof setInterval> | undefined;
  private ending: ReturnType<typeof setTimeout> | undefined;
  private gestures: AbortController | undefined;

  constructor(private readonly onStatus: (status: SoundStatus) => void) {}

  private setStatus(status: SoundStatus): void {
    this.status = status;
    this.onStatus(status);
  }

  /** Browsers only allow this in answer to a click or a key. */
  turnOn(): void {
    if (this.status === 'on') return;
    try {
      this.context ??= new AudioContext({ latencyHint: 'playback' });
      this.orchestra ??= new Orchestra(this.context, this.samples);
      this.make();
    } catch {
      this.fail();
      return;
    }
    // Also while the world is paused: later, there may be no click.
    this.wake();
    this.gestures = new AbortController();
    for (const kind of ['pointerup', 'keydown']) {
      // After a phone call, Safari waits for another touch.
      window.addEventListener(
        kind,
        () => {
          if (this.active) this.wake();
        },
        { signal: this.gestures.signal },
      );
    }
    this.setStatus('on');
    this.update();
  }

  turnOff(): void {
    if (this.status !== 'on') return;
    this.gestures?.abort();
    this.setStatus('off');
    this.update();
  }

  /** In percent. */
  setVolume(volume: number): void {
    this.volume = volume;
    if (this.isHeard) this.orchestra?.setVolume(loudnessOf(volume));
  }

  /** Whether the world is running and somebody can see it. */
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.update();
  }

  /** Where to look for what is to be heard. */
  listenTo(source: () => Surroundings | null): void {
    this.source = source;
    this.mixer.mix(null, 0);
  }

  dispose(): void {
    this.gestures?.abort();
    this.forge?.terminate();
    this.status = 'off';
    this.close();
  }

  private get isHeard(): boolean {
    return this.status === 'on' && this.active;
  }

  private wake(): void {
    if (this.context?.state === 'running') return;
    // If the browser does not want to, the next click tries it again.
    this.context?.resume().catch(() => undefined);
  }

  /** Lets the sound come, or go. */
  private update(): void {
    const { context, orchestra } = this;
    if (!context || !orchestra) return;
    clearTimeout(this.ending);
    clearInterval(this.looking);
    if (this.isHeard) {
      this.wake();
      orchestra.setVolume(loudnessOf(this.volume));
      this.look();
      this.looking = setInterval(this.look, PAUSE);
      return;
    }
    orchestra.setVolume(0);
    this.ending = setTimeout(() => {
      if (this.status === 'on') {
        orchestra.clear();
        void context.suspend();
      } else this.close();
    }, FADE_OUT * 1000);
  }

  private readonly look = (): void => {
    const { context, orchestra } = this;
    // While the browser holds it back, everything would be heard at once afterwards.
    if (!context || !orchestra || context.state !== 'running') return;
    // Not the time of the context: a new one begins at 0 again.
    orchestra.play(this.mixer.mix(this.source(), performance.now() / 1000));
  };

  private close(): void {
    clearTimeout(this.ending);
    clearInterval(this.looking);
    this.orchestra?.clear();
    this.orchestra = undefined;
    if (this.context && this.context.state !== 'closed') void this.context.close();
    this.context = undefined;
  }

  private fail(): void {
    this.gestures?.abort();
    this.forge?.terminate();
    this.close();
    this.setStatus('broken');
  }

  /** Has the sounds made, once. */
  private make(): void {
    if (this.forge) return;
    this.forge = new Worker(new URL('./forge.worker.ts', import.meta.url), { type: 'module' });
    this.forge.onmessage = ({ data }: MessageEvent<Made>) => {
      if (data.kind === 'bed') this.samples.beds.set(data.name, data.sound);
      else this.samples.voices.set(data.name, data.sounds);
    };
    this.forge.onerror = () => {
      this.fail();
    };
  }
}
