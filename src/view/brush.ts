import type { Size } from './camera.ts';

/** The cells from one to another in a straight line, without the first one. */
export function cellsBetween({ width }: Size, from: number, to: number): number[] {
  const [x0, y0] = [from % width, Math.floor(from / width)];
  const [dx, dy] = [(to % width) - x0, Math.floor(to / width) - y0];
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  return Array.from({ length: steps }, (_, index) => {
    const share = (index + 1) / steps;
    return (y0 + Math.round(dy * share)) * width + x0 + Math.round(dx * share);
  });
}

/** The cell next to another one, or the same one at the edge of the map. */
export function neighborCell({ width, height }: Size, at: number, dx: number, dy: number): number {
  const x = Math.min(width - 1, Math.max(0, (at % width) + dx));
  const y = Math.min(height - 1, Math.max(0, Math.floor(at / width) + dy));
  return y * width + x;
}

export type Edge = readonly [x0: number, y0: number, x1: number, y1: number];

/** The border around some cells, as lines between the corners of cells. */
export function outline({ width }: Size, cells: readonly number[]): Edge[] {
  const inside = new Set(cells);
  return cells.flatMap((at) => {
    const [x, y] = [at % width, Math.floor(at / width)];
    const edges: Edge[] = [];
    if (!inside.has(at - width)) edges.push([x, y, x + 1, y]);
    if (!inside.has(at + width)) edges.push([x, y + 1, x + 1, y + 1]);
    if (x === 0 || !inside.has(at - 1)) edges.push([x, y, x, y + 1]);
    if (x === width - 1 || !inside.has(at + 1)) edges.push([x + 1, y, x + 1, y + 1]);
    return edges;
  });
}
