import { CELL } from './camera.ts';
import type { PutGround } from './ground.ts';
import type { Light, Tone } from './lights.ts';
import { toBytes } from './palette.ts';
import { RIPPLE, type Box, type Land, type Painter, type View } from './painter.ts';
import type { Strip } from './scenery.ts';
import {
  GROUND_FRAGMENT,
  GROUND_VERTEX,
  LAMP_FRAGMENT,
  LAMP_VERTEX,
  LIGHT_FRAGMENT,
  SHADOW_FRAGMENT,
  SHADOW_VERTEX,
  SHAPE_FRAGMENT,
  SHAPE_VERTEX,
  SPRITE_FRAGMENT,
  SPRITE_VERTEX,
} from './shaders.ts';
import { getSprites, type Sprite } from './sprites.ts';

type Gl = WebGL2RenderingContext;

/** Red, green, blue and alpha as bytes, multiplied by the alpha, in a single number. */
const inkCache = new Map<string, number>();
function toInk(color: string, alpha = 1): number {
  let whole = inkCache.get(color);
  if (whole === undefined) inkCache.set(color, (whole = parseInt(color.slice(1), 16)));
  const part = (shift: number) => Math.round(((whole >> shift) & 255) * alpha);
  return (part(16) | (part(8) << 8) | (part(0) << 16) | (Math.round(alpha * 255) << 24)) >>> 0;
}
const toVector = (color: string) => toBytes(color).map((part) => part / 255);

/** A list of things of the same kind for the graphics card, which grows when it has to. */
class Batch {
  floats = new Float32Array(0);
  words = new Uint32Array(0);
  halves = new Uint16Array(0);
  /** How many things are in it. */
  count = 0;

  /** `size` is the number of words of each thing. */
  constructor(readonly size: number) {
    this.grow(256);
  }

  /** Makes room for some more, and says at which word they begin. */
  add(count: number): number {
    const start = this.count * this.size;
    this.count += count;
    if (this.count * this.size > this.words.length) this.grow(this.count * 2);
    return start;
  }

  private grow(count: number): void {
    const before = this.words;
    const buffer = new ArrayBuffer(count * this.size * 4);
    this.floats = new Float32Array(buffer);
    this.halves = new Uint16Array(buffer);
    this.words = new Uint32Array(buffer);
    this.words.set(before);
  }
}

/** How dark a shadow is at noon. */
const SHADOW = 0.24;

const SPRITE_WORDS = 5;
const SHAPE_WORDS = 6;
const LAMP_WORDS = 4;
/** The picture of all lights is so many times smaller than the screen. */
const COARSE = 4;

function writeSprite(
  batch: Batch,
  start: number,
  { x, y, width, height, sway, mirrored }: Sprite,
  left: number,
  top: number,
  ink: number,
): void {
  batch.floats[start] = left;
  batch.floats[start + 1] = top;
  batch.halves[start * 2 + 4] = x;
  batch.halves[start * 2 + 5] = y;
  batch.halves[start * 2 + 6] = width | (mirrored ? 256 : 0);
  batch.halves[start * 2 + 7] = height | (sway << 8);
  batch.words[start + 4] = ink;
}

/** Adds all that is in another list. */
function append(batch: Batch, { words, count, size }: Batch): void {
  const start = batch.add(count);
  batch.words.set(words.subarray(0, count * size), start);
}

const WHITE = toInk('#ffffff');

/** Gives a graphics context back. Browsers only allow a few of them, and do not clean up at once. */
export function releaseContext(canvas: HTMLCanvasElement): void {
  canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
}

interface Program {
  program: WebGLProgram;
  /** Where its uniforms are. */
  at: Readonly<Record<string, WebGLUniformLocation | null>>;
}

function createProgram(gl: Gl, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('The graphics card is gone');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'A shader does not work');
  }
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  const names = Array.from(
    { length: count },
    // The name of an array ends with [0].
    (_, index) => gl.getActiveUniform(program, index)?.name.replace('[0]', '') ?? '',
  );
  const at = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  return { program, at };
}

/**
 * Draws with the graphics card. The ground is one large texture with the numbers of its colors.
 * Everything else is collected during an image and then handed over in as few parts as possible.
 */
export class SwiftPainter implements Painter {
  private readonly ground: Program;
  private readonly sprite: Program;
  private readonly shape: Program;
  private readonly shadow: Program;
  private readonly lamp: Program;
  private readonly lighting: Program;
  /** The picture of all lights, as large as the screen needs it. Null until something shines. */
  private lamps: { texture: WebGLTexture; frame: WebGLFramebuffer } | null = null;
  /** How the lists are read. The ground is drawn without any. */
  private readonly quads: WebGLVertexArrayObject;
  private readonly buffers: Record<'sprites' | 'shapes' | 'shadows' | 'lights', WebGLBuffer>;
  private readonly sprites = new Batch(SPRITE_WORDS);
  private readonly shapes = new Batch(SHAPE_WORDS);
  /** What casts a shadow. All of them are drawn right on the ground. */
  private readonly shadows = new Batch(SPRITE_WORDS);
  private readonly lights = new Batch(LAMP_WORDS);
  private ambient: Tone = [1, 1, 1];
  /** What comes after what: things from one of the lists, up to a number, or the light on all of it. */
  private readonly order: { list: 'sprites' | 'shapes' | 'lights'; end: number }[] = [];
  /** The strips of the scenery, ready for the graphics card, and the shadows right below them. */
  private readonly strips: ({ plants: Batch; contacts: Batch } | undefined)[] = [];
  private view!: View;
  private step = 0;

  /** Takes a canvas that has nothing on it, or one that has lost all it had. */
  static create(canvas: HTMLCanvasElement, land: Land): SwiftPainter | null {
    try {
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        // So that a shadow on a shadow is not darker.
        stencil: true,
        // Without a real graphics card, the plain painter is faster.
        failIfMajorPerformanceCaveat: true,
      });
      return gl && new SwiftPainter(canvas, gl, land);
    } catch {
      return null;
    }
  }

  private constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly gl: Gl,
    private readonly land: Land,
  ) {
    // A card that has come back still tells that it was gone.
    gl.getError();
    const { map } = land;
    const [width, height] = [map.width * CELL, map.height * CELL];
    // Both are textures. If one of them does not fit, the plain painter takes over.
    const { atlas } = getSprites();
    const largest = Math.max(width, height, atlas.width, atlas.height);
    if (largest > (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number)) {
      throw new Error('This graphics card cannot hold the map or the drawings');
    }
    this.ground = createProgram(gl, GROUND_VERTEX, GROUND_FRAGMENT);
    this.sprite = createProgram(gl, SPRITE_VERTEX, SPRITE_FRAGMENT);
    this.shape = createProgram(gl, SHAPE_VERTEX, SHAPE_FRAGMENT);
    this.shadow = createProgram(gl, SHADOW_VERTEX, SHADOW_FRAGMENT);
    this.lamp = createProgram(gl, LAMP_VERTEX, LAMP_FRAGMENT);
    this.lighting = createProgram(gl, GROUND_VERTEX, LIGHT_FRAGMENT);
    this.buffers = {
      sprites: gl.createBuffer(),
      shapes: gl.createBuffer(),
      shadows: gl.createBuffer(),
      lights: gl.createBuffer(),
    };
    this.quads = gl.createVertexArray();
    gl.bindVertexArray(this.quads);
    for (let index = 0; index < 3; index++) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribDivisor(index, 1);
    }

    const texture = (unit: number) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
        gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
      }
    };
    texture(1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    // From here on, only the ground changes.
    texture(0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, width, height);

    gl.useProgram(this.ground.program);
    this.changeInks();
    gl.uniform3fv(this.ground.at['ripple'] ?? null, toVector(RIPPLE));
    gl.useProgram(this.sprite.program);
    gl.uniform1i(this.sprite.at['atlas'] ?? null, 1);
    gl.useProgram(this.shadow.program);
    gl.uniform1i(this.shadow.at['atlas'] ?? null, 1);
    gl.useProgram(this.lighting.program);
    gl.uniform1i(this.lighting.at['lamps'] ?? null, 2);
    gl.stencilFunc(gl.EQUAL, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) {
      throw new Error('The graphics card has no room for the map');
    }
  }

  readonly putGround: PutGround = (x, y, width, height, inks) => {
    const { gl } = this;
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      x * CELL,
      y * CELL,
      width * CELL,
      height * CELL,
      gl.RED_INTEGER,
      gl.UNSIGNED_BYTE,
      inks,
    );
  };

  changeInks(): boolean {
    const { gl, ground, land } = this;
    gl.useProgram(ground.program);
    gl.uniform3fv(ground.at['inks'] ?? null, land.inks.flatMap(toVector));
    return true;
  }

  changeStrip(_at: number, { index }: Strip): void {
    this.strips[index] = undefined;
  }

  start(view: View): void {
    this.view = view;
    const { canvas, gl } = this;
    if (canvas.width !== view.width || canvas.height !== view.height) {
      canvas.width = view.width;
      canvas.height = view.height;
      gl.viewport(0, 0, view.width, view.height);
      // The next light gets one that fits.
      this.dropLamps();
    }
    this.sprites.count = 0;
    this.shapes.count = 0;
    this.shadows.count = 0;
    this.lights.count = 0;
    this.order.length = 0;
  }

  drawGround(step: number): void {
    this.step = step;
    const { scenery } = this.land;
    const { y0, y1 } = this.view.bounds;
    for (let y = y0; y < y1; y++) {
      for (const strip of scenery.stripsOf(y)) {
        if (!scenery.isEmpty(strip)) append(this.sprites, this.readyStrip(strip).contacts);
      }
    }
    if (this.sprites.count > 0) this.note('sprites');
  }

  /** Notes that something was added to a list. */
  private note(list: 'sprites' | 'shapes'): void {
    const last = this.order.at(-1);
    if (last?.list === list) last.end = this[list].count;
    else this.order.push({ list, end: this[list].count });
  }

  drawStrip(strip: Strip): void {
    const { plants } = this.readyStrip(strip);
    append(this.sprites, plants);
    this.note('sprites');
    if (this.view.sun.strength > 0) append(this.shadows, plants);
  }

  private readyStrip(strip: Strip): { plants: Batch; contacts: Batch } {
    const known = this.strips[strip.index];
    if (known) return known;
    const { scenery, map } = this.land;
    const ready = { plants: new Batch(SPRITE_WORDS), contacts: new Batch(SPRITE_WORDS) };
    const into = (batch: Batch) => (sprite: Sprite, left: number, top: number) => {
      writeSprite(batch, batch.add(1), sprite, left, top, WHITE);
    };
    scenery.each(strip, 0, map.width, into(ready.plants));
    scenery.eachContact(strip, 0, map.width, into(ready.contacts));
    this.strips[strip.index] = ready;
    return ready;
  }

  castShadow(sprite: Sprite, x: number, y: number): void {
    if (this.view.sun.strength === 0) return;
    const [left, top] = [x - sprite.width / 2, y - sprite.height + 1];
    writeSprite(this.shadows, this.shadows.add(1), sprite, left, top, 0);
  }

  stamp(sprite: Sprite, x: number, y: number, alpha = 1): void {
    const ink = alpha < 1 ? toInk('#ffffff', alpha) : WHITE;
    const [left, top] = [x - sprite.width / 2, y - sprite.height + 1];
    writeSprite(this.sprites, this.sprites.add(1), sprite, left, top, ink);
    this.note('sprites');
  }

  fill(color: string, x: number, y: number, width: number, height: number): void {
    const { white } = getSprites();
    if (width > white.width || height > white.height) {
      const { left, top, zoom } = this.view;
      const [w, h] = [width * zoom, height * zoom];
      this.addShape(left + x * zoom, top + y * zoom, w, h, toInk(color), 0);
      return;
    }
    const part = { x: white.x, y: white.y, width, height, sway: 0, mirrored: false };
    writeSprite(this.sprites, this.sprites.add(1), part, x, y, toInk(color));
    this.note('sprites');
  }

  ring(
    color: string,
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    thickness: number,
  ): void {
    const { left, top, zoom } = this.view;
    this.addShape(
      left + (x - radiusX) * zoom,
      top + (y - radiusY) * zoom,
      radiusX * 2 * zoom,
      radiusY * 2 * zoom,
      toInk(color),
      thickness,
    );
  }

  light(ambient: Tone, lights: readonly Light[]): void {
    const { left, top, zoom, width, height } = this.view;
    this.ambient = ambient;
    for (const { x, y, radius, tone, strength } of lights) {
      const [middle, down, reach] = [left + x * zoom, top + y * zoom, radius * zoom];
      if (middle + reach < 0 || middle - reach > width) continue;
      if (down + reach < 0 || down - reach > height) continue;
      const start = this.lights.add(1);
      const { floats, words } = this.lights;
      floats[start] = middle;
      floats[start + 1] = down;
      floats[start + 2] = reach;
      const [red, green, blue] = tone.map((part) => Math.round(part * strength * 255));
      words[start + 3] = ((red ?? 0) | ((green ?? 0) << 8) | ((blue ?? 0) << 16)) >>> 0;
    }
    if (this.lights.count === 0 && ambient.every((part) => part === 1)) return;
    this.order.push({ list: 'lights', end: this.lights.count });
  }

  cover(color: string, alpha: number, boxes: readonly Box[]): void {
    const ink = toInk(color, alpha);
    for (const [x, y, width, height] of boxes) this.addShape(x, y, width, height, ink, 0);
  }

  private addShape(
    x: number,
    y: number,
    width: number,
    height: number,
    ink: number,
    thickness: number,
  ): void {
    const start = this.shapes.add(1);
    const { floats, words } = this.shapes;
    floats[start] = x;
    floats[start + 1] = y;
    floats[start + 2] = width;
    floats[start + 3] = height;
    words[start + 4] = ink;
    floats[start + 5] = thickness;
    this.note('shapes');
  }

  finish(): void {
    const { gl, view, step } = this;
    const { left, top, zoom, width, height, wind, beat } = view;
    // More than sixteen looks for a pixel would not make it any better.
    const taps = Math.min(4, Math.ceil(1 / zoom - 0.01));

    gl.useProgram(this.ground.program);
    gl.uniform2f(this.ground.at['corner'] ?? null, left, top);
    gl.uniform1f(this.ground.at['zoom'] ?? null, zoom);
    gl.uniform1f(this.ground.at['height'] ?? null, height);
    gl.uniform1i(this.ground.at['step23'] ?? null, step);
    gl.uniform1i(this.ground.at['taps'] ?? null, taps);
    gl.uniform1f(this.ground.at['beat'] ?? null, beat ?? -1);
    gl.uniform1f(this.ground.at['force'] ?? null, wind.force);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(this.quads);
    this.drawShadows();

    gl.useProgram(this.shape.program);
    gl.uniform2f(this.shape.at['screen'] ?? null, width, height);
    gl.useProgram(this.sprite.program);
    gl.uniform2f(this.sprite.at['corner'] ?? null, left, top);
    gl.uniform1f(this.sprite.at['zoom'] ?? null, zoom);
    gl.uniform2f(this.sprite.at['screen'] ?? null, width, height);
    gl.uniform1i(this.sprite.at['taps'] ?? null, taps);
    const force = beat === null ? 0 : wind.force;
    gl.uniform3f(this.sprite.at['wind'] ?? null, wind.side, force, beat ?? 0);

    for (const list of ['sprites', 'shapes'] as const) {
      const { words, count, size } = this[list];
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[list]);
      gl.bufferData(gl.ARRAY_BUFFER, words, gl.STREAM_DRAW, 0, count * size);
    }
    const drawn = { sprites: 0, shapes: 0 };
    for (const { list, end } of this.order) {
      if (list === 'lights') {
        this.drawLight();
        continue;
      }
      const start = drawn[list];
      drawn[list] = end;
      const stride = this[list].size * 4;
      const from = start * stride;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[list]);
      if (list === 'sprites') {
        gl.useProgram(this.sprite.program);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, from);
        gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_SHORT, stride, from + 8);
        gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, stride, from + 16);
      } else {
        gl.useProgram(this.shape.program);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, from);
        gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, stride, from + 16);
        gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, from + 20);
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, end - start);
    }
  }

  /** Makes room for the picture of all lights. */
  private createLamps(): { texture: WebGLTexture; frame: WebGLFramebuffer } {
    const { gl, view } = this;
    const [texture, frame] = [gl.createTexture(), gl.createFramebuffer()];
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const [width, height] = [view.width, view.height].map((side) => Math.ceil(side / COARSE));
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width ?? 1, height ?? 1);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    // The ground expects to be the one that changes.
    gl.activeTexture(gl.TEXTURE0);
    return { texture, frame };
  }

  private dropLamps(): void {
    if (!this.lamps) return;
    this.gl.deleteFramebuffer(this.lamps.frame);
    this.gl.deleteTexture(this.lamps.texture);
    this.lamps = null;
  }

  /** Multiplies all that is on the canvas with the light there. */
  private drawLight(): void {
    const { gl, lights, view, lighting, lamp } = this;
    const { width, height } = view;
    if (lights.count > 0) {
      this.lamps ??= this.createLamps();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.lamps.frame);
      gl.viewport(0, 0, Math.ceil(width / COARSE), Math.ceil(height / COARSE));
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      // Many lights together come closer to full light, and never go beyond it.
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      gl.useProgram(lamp.program);
      gl.uniform2f(lamp.at['screen'] ?? null, width, height);
      const stride = LAMP_WORDS * 4;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.lights);
      gl.bufferData(gl.ARRAY_BUFFER, lights.words, gl.STREAM_DRAW, 0, lights.count * LAMP_WORDS);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, stride, 12);
      // There are only two values for each light, and the third one of the list has to be somewhere.
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lights.count);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
    }
    gl.blendFunc(gl.DST_COLOR, gl.SRC_COLOR);
    gl.useProgram(lighting.program);
    gl.uniform3f(lighting.at['ambient'] ?? null, ...this.ambient);
    gl.uniform1i(lighting.at['lit'] ?? null, lights.count > 0 ? 1 : 0);
    gl.uniform2f(lighting.at['corner'] ?? null, view.left, view.top);
    gl.uniform1f(lighting.at['zoom'] ?? null, view.zoom);
    gl.uniform2f(lighting.at['screen'] ?? null, width, height);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(this.quads);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private drawShadows(): void {
    const { gl, shadow, shadows, view } = this;
    if (shadows.count === 0) return;
    const { at, program } = shadow;
    gl.useProgram(program);
    gl.uniform2f(at['corner'] ?? null, view.left, view.top);
    gl.uniform1f(at['zoom'] ?? null, view.zoom);
    gl.uniform2f(at['screen'] ?? null, view.width, view.height);
    gl.uniform1f(at['lean'] ?? null, view.sun.lean);
    gl.uniform1f(at['strength'] ?? null, view.sun.strength * SHADOW);
    const stride = SPRITE_WORDS * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.shadows);
    gl.bufferData(gl.ARRAY_BUFFER, shadows.words, gl.STREAM_DRAW, 0, shadows.count * SPRITE_WORDS);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_SHORT, stride, 8);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, stride, 16);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shadows.count);
    gl.disable(gl.STENCIL_TEST);
  }

  dispose(): void {
    this.dropLamps();
    releaseContext(this.canvas);
  }
}
