import type { Land, Painter } from './painter.ts';
import { PlainPainter } from './plain.ts';
import { SwiftPainter, releaseContext } from './swift.ts';

/** After so many losses, the graphics card is left alone. */
const MAX_LOSSES = 3;

/**
 * Holds the canvas and chooses who draws on it. A graphics card can be taken away from a page at any
 * time. Then the plain painter goes on at once, until the card comes back, if it ever does.
 */
export class Easel {
  painter: Painter;
  /** The canvas of the graphics card whose context may go and come back, and how to forget it. */
  private watched: { canvas: HTMLCanvasElement; end: AbortController } | null = null;
  private losses = 0;
  /** Whether the graphics card can be used now. */
  capable = true;

  /** `onChange` is called when another painter has taken over, who does not know the ground yet. */
  constructor(
    private readonly host: HTMLElement,
    private readonly land: Land,
    private simple: boolean,
    private readonly onChange: () => void,
  ) {
    this.painter = this.pick();
    this.show();
  }

  /** Whether the user wants the plain drawing. */
  setSimple(simple: boolean): void {
    if (simple === this.simple) return;
    this.simple = simple;
    if (simple ? this.painter instanceof PlainPainter : !this.capable) return;
    this.replace(this.pick());
  }

  dispose(): void {
    this.forget();
    this.painter.dispose();
    this.painter.canvas.remove();
  }

  private pick(): Painter {
    const swift = this.simple || !this.capable ? null : this.pickSwift();
    if (!this.simple && !swift) this.capable = false;
    return swift ?? new PlainPainter(this.land);
  }

  private pickSwift(): SwiftPainter | null {
    const canvas = document.createElement('canvas');
    const swift = SwiftPainter.create(canvas, this.land);
    if (!swift) return null;
    this.forget();
    const end = new AbortController();
    this.watched = { canvas, end };
    const options = { signal: end.signal };
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        this.losses++;
        // Asks for it to come back.
        if (this.losses < MAX_LOSSES) event.preventDefault();
        else this.forget();
        this.capable = false;
        this.painter = new PlainPainter(this.land);
        this.show();
        this.onChange();
      },
      options,
    );
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        const again = this.simple ? null : SwiftPainter.create(canvas, this.land);
        if (again) {
          this.capable = true;
          this.replace(again);
          return;
        }
        // Nobody draws here any more. The next one gets a canvas of its own.
        this.forget();
        releaseContext(canvas);
        this.capable = this.simple;
        this.onChange();
      },
      options,
    );
    return swift;
  }

  private forget(): void {
    this.watched?.end.abort();
    this.watched = null;
  }

  private replace(painter: Painter): void {
    const before = this.painter;
    if (this.watched?.canvas !== painter.canvas) this.forget();
    this.painter = painter;
    before.dispose();
    this.show();
    this.onChange();
  }

  private show(): void {
    const { canvas } = this.painter;
    canvas.className = 'block size-full';
    canvas.dataset['painter'] = this.painter instanceof PlainPainter ? 'plain' : 'swift';
    this.host.replaceChildren(canvas);
  }
}
