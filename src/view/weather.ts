import type { Weather } from '../sim/index.ts';

/** Seconds until rain or drought has come or gone. */
const FADE = 1.2;
const DROP_SPEED = 620;

/**
 * Draws rain and drought over the map. Nothing here flashes: the light changes once, slowly, and the
 * rain falls evenly.
 */
export class Sky {
  /** From 0 to 1. */
  private rain = 0;
  private drought = 0;

  /** Moves on by some seconds, and says whether anything has changed. */
  fade(weather: Weather, seconds: number): boolean {
    const next = (value: number, on: boolean) =>
      Math.min(1, Math.max(0, value + (on ? seconds : -seconds) / FADE));
    const [rain, drought] = [
      next(this.rain, weather === 'rain'),
      next(this.drought, weather === 'drought'),
    ];
    const changed = rain !== this.rain || drought !== this.drought;
    this.rain = rain;
    this.drought = drought;
    return changed;
  }

  /** `beat` is the time in seconds, which stands still in a pause. */
  draw(context: CanvasRenderingContext2D, ratio: number, beat: number): void {
    const { width, height } = context.canvas;
    if (this.drought > 0) {
      context.fillStyle = `rgb(226 160 62 / ${0.2 * this.drought})`;
      context.fillRect(0, 0, width, height);
    }
    if (this.rain === 0) return;
    context.fillStyle = `rgb(38 66 104 / ${0.22 * this.rain})`;
    context.fillRect(0, 0, width, height);

    const drops = Math.min(260, Math.round((width * height) / (ratio * ratio * 4200)));
    const [tall, wide] = [height / ratio + 40, width / ratio + 40];
    context.fillStyle = `rgb(214 232 246 / ${0.5 * this.rain})`;
    context.beginPath();
    for (let drop = 0; drop < drops; drop++) {
      const near = 0.75 + ((drop * 37) % 50) / 100;
      const y = (((drop * 7919) % 9973) / 9973) * tall + beat * DROP_SPEED * near;
      const round = Math.floor(y / tall);
      const x = ((((drop + round * 31) * 6151) % 9967) / 9967) * wide;
      const [left, top] = [x - 20, (y % tall) - 20];
      // A slanted line of three pixels.
      for (let part = 0; part < 3; part++) {
        context.rect(
          Math.round((left - part * 1.5) * ratio),
          Math.round((top + part * 5 * near) * ratio),
          Math.ceil(1.5 * ratio),
          Math.ceil(5 * near * ratio),
        );
      }
    }
    context.fill();
  }
}
