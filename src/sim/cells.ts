/** One value for each cell of the map, row by row. */
export type Cells = Uint8Array | Uint16Array | Int32Array;

/** The value of a cell that is known to be on the map. */
export function cell(cells: Cells, index: number): number {
  return cells[index] as number;
}
