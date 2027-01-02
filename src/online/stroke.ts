import type { Sketch } from '../live/protocol.ts';
import { TRAITS, brushCells, type Action } from '../sim/index.ts';
import { MAX_ANIMALS_AT_ONCE, MAX_FIRES } from '../together/limits.ts';
import { MAX_CELLS, MAX_PLACES, type Wish } from '../together/protocol.ts';

type Brush = Extract<Action, { kind: 'brush' }>;

/**
 * Collects a stroke until the brush is lifted, because each message counts. It takes as much of it as
 * a shared world allows at once, and leaves out the rest.
 */
export class StrokeCollector {
  isCut = false;
  readonly id: number;
  private readonly brush: Brush['brush'];
  private readonly places = new Set<number>();
  private readonly cells = new Set<number>();
  private readonly most: number;
  private readonly size: Brush['size'];

  constructor(
    private readonly map: { width: number; height: number },
    { brush, stroke, size }: Brush,
  ) {
    this.id = stroke;
    this.brush = brush;
    const isAnimal = brush in TRAITS;
    this.most = isAnimal ? MAX_ANIMALS_AT_ONCE : brush === 'fire' ? MAX_FIRES : MAX_PLACES;
    // These are always put on single cells.
    this.size = isAnimal || brush === 'fire' ? 0 : size;
  }

  add(places: readonly number[]): void {
    for (const at of places) {
      if (this.places.has(at)) continue;
      const fresh = brushCells(this.map, at, this.size).filter((cell) => !this.cells.has(cell));
      if (this.places.size >= this.most || this.cells.size + fresh.length > MAX_CELLS) {
        this.isCut = true;
        return;
      }
      // A brush that hardly moves would use up all places without painting anything.
      if (fresh.length === 0) continue;
      this.places.add(at);
      for (const cell of fresh) this.cells.add(cell);
    }
  }

  /** What it is going to look like, if the keeper agrees. */
  get sketch(): Sketch {
    return { brush: this.brush, cells: [...this.cells] };
  }

  get wish(): Wish {
    return { kind: 'brush', brush: this.brush, size: this.size, places: [...this.places] };
  }
}
