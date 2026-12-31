/**
 * Drawings are text: a letter is a pixel in a color of a palette, a dot is nothing. All of them are
 * made here in the app, by hand or by the rules below.
 */
export type Drawing = readonly string[];
export type Palette = Record<string, string>;

/** Always the same number from 0 to 1 for a pixel, so that a drawing always looks the same. */
export const grain = (x: number, y: number, seed = 0) =>
  (Math.imul(x * 374_761 + y * 668_265 + seed * 9973 + 1, 0x9e37_79b1) >>> 16) / 65_536;

const EMPTY = '.';

/** A drawing that is made pixel by pixel. */
export class Sketch {
  private readonly rows: string[][];

  constructor(width: number, height: number) {
    this.rows = Array.from({ length: height }, () => Array<string>(width).fill(EMPTY));
  }

  get(x: number, y: number): string {
    return this.rows[y]?.[x] ?? EMPTY;
  }

  /** Leaves out what is not on the drawing. */
  set(x: number, y: number, letter: string): void {
    const row = this.rows[y];
    if (row && x >= 0 && x < row.length) row[x] = letter;
  }

  toDrawing(): Drawing {
    return this.rows.map((row) => row.join(''));
  }
}

/** A round part of something, with its middle and its size to the side and upwards. */
export type Blob = readonly [x: number, y: number, radiusX: number, radiusY: number];

/** The light comes from the upper left, and a bit from the front. */
const LIGHT_FROM = [-0.5, -0.68, 0.54] as const;

/**
 * Puts round parts onto a sketch, the later ones in front. `tones` are letters from light to dark,
 * and `rough` is how uneven the surface looks.
 */
export function shadeBlobs(
  sketch: Sketch,
  blobs: readonly Blob[],
  tones: string,
  rough: number,
  seed: number,
): void {
  for (const [cx, cy, rx, ry] of blobs) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const [dx, dy] = [(x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry];
        const reach = dx * dx + dy * dy;
        // An uneven edge.
        if (reach > 1 - grain(x, y, seed + 5) * rough * 0.5) continue;
        const front = Math.sqrt(1 - reach);
        const light = dx * LIGHT_FROM[0] + dy * LIGHT_FROM[1] + front * LIGHT_FROM[2];
        const tone = (1.02 - light) * 0.74 + (grain(x, y, seed) - 0.5) * rough;
        const index = Math.min(tones.length - 1, Math.max(0, Math.floor(tone * tones.length)));
        sketch.set(x, y, tones[index] ?? EMPTY);
      }
    }
  }
}

/** Moves a part of a drawing up or down. What it leaves is empty. */
export function shiftPart(
  drawing: Drawing,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  down: number,
): Drawing {
  const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  return drawing.map((row, y) =>
    Array.from(row, (letter, x) => {
      const moved = inside(x, y - down) ? (drawing[y - down]?.[x] ?? EMPTY) : EMPTY;
      if (moved !== EMPTY) return moved;
      return inside(x, y) ? EMPTY : letter;
    }).join(''),
  );
}

/** Exchanges two letters from some row on. */
export function swapLetters(drawing: Drawing, from: number, [a, b]: readonly [string, string]) {
  return drawing.map((row, y) =>
    y < from
      ? row
      : Array.from(row, (letter) => (letter === a ? b : letter === b ? a : letter)).join(''),
  );
}
