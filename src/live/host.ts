import {
  TICKS_PER_SECOND,
  applyAction,
  restoreWorld,
  stepWorld,
  takeSnapshot,
  type World,
} from '../sim/index.ts';
import { frameLength, lookOf, writeFrame } from './frame.ts';
import type { FromWorker, Speed, ToWorker } from './protocol.ts';

/** Runs a world and sends it to the screen, tick by tick. The worker is only a shell around it. */
export class WorldHost {
  private world: World | undefined;
  private looks = new Uint16Array();
  private speed: Speed = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** When the next tick is due. */
  private due = 0;
  private spare: Int32Array<ArrayBuffer>[] = [];

  constructor(private readonly send: (message: FromWorker, transfer: Transferable[]) => void) {}

  receive(message: ToWorker): void {
    switch (message.type) {
      case 'start': {
        const world = restoreWorld(message.world);
        const { width, height } = world;
        this.world = world;
        this.looks = Uint16Array.from(world.terrain, (_, at) => lookOf(world, at));
        this.spare = [];
        this.send({ type: 'world', width, height, looks: this.looks }, []);
        this.sendFrame(world);
        this.restartClock();
        break;
      }
      case 'speed':
        this.speed = message.speed;
        this.restartClock();
        break;
      case 'act':
        if (!this.world) break;
        applyAction(this.world, message.action);
        this.sendFrame(this.world);
        break;
      case 'save':
        if (this.world) this.send({ type: 'saved', world: takeSnapshot(this.world) }, []);
        break;
      case 'lift':
        // Here, everything happens as soon as it is painted.
        break;
      case 'step':
        if (this.speed === 0) this.tick();
        break;
      case 'recycle':
        // One of the world before may still have been on its way. It could be too short.
        if (this.world && message.frame.length === frameLength(this.world)) {
          this.spare.push(message.frame);
        }
    }
  }

  private sendFrame(world: World): void {
    const frame = this.spare.pop() ?? new Int32Array(frameLength(world));
    writeFrame(frame, world, this.looks);
    this.send({ type: 'frame', frame, events: world.events }, [frame.buffer]);
  }

  private tick(): void {
    if (!this.world) return;
    stepWorld(this.world);
    this.sendFrame(this.world);
  }

  /** Whatever was planned before is forgotten. */
  private restartClock(): void {
    clearTimeout(this.timer);
    this.due = performance.now();
    this.schedule();
  }

  private schedule(): void {
    if (this.speed === 0 || !this.world) return;
    const pause = 1000 / (TICKS_PER_SECOND * this.speed);
    // On a slow device the world gets slower. It never tries to catch up in a rush.
    this.due = Math.max(this.due + pause, performance.now());
    this.timer = setTimeout(() => {
      this.tick();
      this.schedule();
    }, this.due - performance.now());
  }
}
