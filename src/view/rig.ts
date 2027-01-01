import { Sketch, type Drawing } from './art.ts';

/**
 * Four-legged animals are put together from a body, a neck, a tail and legs with joints. Only their
 * heads are drawn by hand. This way, all pictures of a step fit together.
 */

/** A round end of a part: its middle and its radius. Pixels go to the right and down. */
type Knob = readonly [x: number, y: number, radius: number];
/** Letters from light to dark: what the sun shines on, the fur, and what is in the shade. */
type Tones = readonly [light: string, main: string, dark: string];

/** A head that is drawn by hand, and the pixel of it that sits on the end of the neck. */
export interface Head {
  drawing: Drawing;
  joint: readonly [x: number, y: number];
}

export interface Rig {
  width: number;
  height: number;
  tones: Tones;
  /** The lowest row of the belly, if it has another color. */
  belly?: string;
  /** Hairs along the back, if they have another color. */
  mane?: string;
  /** The body from the hips to the chest. */
  hips: Knob;
  waist: Knob;
  chest: Knob;
  /** How thick the neck is at the chest and below the head, and where it ends. */
  neck: readonly [from: number, to: number];
  nape: readonly [x: number, y: number];
  head: Head;
  /** From its root to its tip, as steps away from the hips. */
  tail: readonly Knob[];
  tailTones: Tones;
  /** The letter of its tip. */
  tip?: string;
  /** How thick the legs are: at the top of a hind leg and of a front leg, and at the foot. */
  legs: readonly [hind: number, front: number, foot: number];
  /** The color of the feet, and of those on the far side, and how many rows have it. */
  feet: readonly [near: string, far: string, rows: number];
  /** What the young of some species have on their backs. */
  coat?: { letter: string; kind: 'spots' | 'stripes' };
  /** How far apart the two legs of a pair stand. */
  apart: number;
  /** How far a foot goes to the front and back in a walk and in a run. */
  reach: readonly [walk: number, run: number];
  /** The head while it eats, if it looks another way, and where the neck ends then. */
  bowed: { head?: Head; nape: readonly [x: number, y: number] };
  /** The head while it sleeps, if it looks another way, where the neck ends, and the height of all. */
  resting: { head?: Head; nape: readonly [x: number, y: number]; height: number };
  /** The head while it looks up, or the one of the animal when it sits or stands up. */
  raised?: { head?: Head; nape: readonly [x: number, y: number]; height?: number };
}

/** A drawing, and the column where the head begins: no marks of the fur go there. */
export interface Picture {
  drawing: Drawing;
  head: number;
  /** No marks above this row, if the head is above the back. */
  top?: number;
}

interface Foot {
  x: number;
  lift: number;
}
/** How the parts are moved for one picture. */
export interface Stance {
  /** For the near and the far hind leg, and then for the front legs. */
  feet: readonly [Foot, Foot, Foot, Foot];
  /** How far the hips and the chest are above where they belong, and how far apart. */
  hips: number;
  chest: number;
  stretch: number;
  nape: readonly [x: number, y: number];
  head: Head;
  /** How far the tip of the tail is up. */
  wag: number;
  /** Where the neck begins, above the middle of the chest. */
  neck?: number;
}

/** Room for what moves beyond the body. What is empty is cut off in the end. */
const SPARE = 6;

const still: Foot = { x: 0, lift: 0 };

type Fur = Pick<Rig, 'belly' | 'mane' | 'coat'>;

class Model {
  readonly sketch: Sketch;
  private readonly width: number;
  private readonly height: number;
  constructor(width: number, height: number) {
    this.width = width + SPARE * 2;
    this.height = height + SPARE;
    this.sketch = new Sketch(this.width, this.height);
  }

  /** All pixels of some chains of knobs. */
  cover(chains: readonly (readonly Knob[])[]): Uint8Array {
    const inside = new Uint8Array(this.width * this.height);
    for (const chain of chains) {
      chain.forEach((knob, index) => {
        if (index === 0 && chain.length > 1) return;
        this.join(chain[index - 1] ?? knob, knob, inside);
      });
    }
    return inside;
  }

  /** The pixels between two knobs, and those of the knobs. */
  private join([x0, y0, r0]: Knob, [x1, y1, r1]: Knob, inside: Uint8Array): void {
    const [dx, dy, widest] = [x1 - x0, y1 - y0, Math.max(r0, r1)];
    const length = dx * dx + dy * dy || 1;
    const first = (a: number, b: number) =>
      Math.max(0, Math.floor(Math.min(a, b) - widest) + SPARE);
    const last = (a: number, b: number, size: number) =>
      Math.min(size - 1, Math.ceil(Math.max(a, b) + widest) + SPARE);
    for (let row = first(y0, y1); row <= last(y0, y1, this.height); row++) {
      for (let column = first(x0, x1); column <= last(x0, x1, this.width); column++) {
        const [x, y] = [column + 0.5 - SPARE - x0, row + 0.5 - SPARE - y0];
        const share = Math.min(1, Math.max(0, (x * dx + y * dy) / length));
        const [away, aside] = [x - dx * share, y - dy * share];
        const radius = r0 + (r1 - r0) * share;
        if (away * away + aside * aside <= radius * radius) inside[row * this.width + column] = 1;
      }
    }
  }

  /** Paints a part: light where it begins from above, and dark where it ends. */
  paint(inside: Uint8Array, [light, main, dark]: Tones, { belly, mane, coat }: Fur = {}) {
    for (let x = 0; x < this.width; x++) {
      const rows: number[] = [];
      for (let y = 0; y < this.height; y++) if (inside[y * this.width + x]) rows.push(y);
      const [top = 0, bottom = 0] = [rows[0], rows.at(-1)];
      const tall = bottom - top + 1;
      for (const y of rows) {
        const [above, below] = [y - top, bottom - y];
        let letter = main;
        if (above < tall * 0.2) letter = light;
        else if (below < tall * 0.26) letter = dark;
        if (belly !== undefined && below === 0 && tall > 3) letter = belly;
        if (mane !== undefined && above === 0) letter = mane;
        if (coat && above > 0 && below > tall * 0.25) {
          const spotted = coat.kind === 'spots' && above % 2 === 1 && (x + above) % 4 === 1;
          const striped = coat.kind === 'stripes' && above % 2 === 1;
          if (spotted || striped) letter = coat.letter;
        }
        this.sketch.set(x, y, letter);
      }
    }
  }

  set(x: number, y: number, letter: string): void {
    this.sketch.set(Math.floor(x) + SPARE, Math.floor(y) + SPARE, letter);
  }

  fill(inside: Uint8Array, letterAt: (y: number) => string): void {
    inside.forEach((used, at) => {
      if (used === 0) return;
      const [x, y] = [at % this.width, Math.floor(at / this.width)];
      this.sketch.set(x, y, letterAt(y - SPARE));
    });
  }

  put({ drawing, joint }: Head, x: number, y: number): void {
    drawing.forEach((row, line) => {
      Array.from(row, (letter, column) => {
        if (letter === '.') return;
        this.set(Math.round(x) - joint[0] + column, Math.round(y) - joint[1] + line, letter);
      });
    });
  }

  /** Cuts off what is empty: above, and as much on one side as on the other, so that it stays in the middle. */
  finish(head: number): Picture {
    const rows = this.sketch.toDrawing();
    const isEmpty = (x: number) => rows.every((row) => row[x] === '.');
    let side = 0;
    while (isEmpty(side) && isEmpty(this.width - 1 - side)) side++;
    const top = rows.findIndex((row) => /[^.]/.test(row));
    return {
      drawing: rows.slice(top).map((row) => row.slice(side, this.width - side)),
      head: Math.floor(head) + SPARE - side,
    };
  }
}

/** A leg with one joint, which is behind it or in front of it. */
function legOf(from: readonly [number, number], to: readonly [number, number], bend: number) {
  const middle = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] as const;
  return [middle[0] + bend, middle[1]] as const;
}

function drawStance(rig: Rig, stance: Stance): Picture {
  const { width, height, tones, legs, apart, feet: colors } = rig;
  const model = new Model(width, height);
  const ground = height - 0.5;
  const shift = ([x, y, radius]: Knob, up: number, side: number): Knob => [
    x + side,
    y - up,
    radius,
  ];
  const hips = shift(rig.hips, stance.hips, -stance.stretch / 2);
  const waist = shift(rig.waist, (stance.hips + stance.chest) / 2, 0);
  const chest = shift(rig.chest, stance.chest, stance.stretch / 2);

  const leg = (index: number): void => {
    const { x, lift } = stance.feet[index] ?? still;
    const [hind, far] = [index < 2, index % 2 === 1];
    const root = hind ? hips : chest;
    const side = far ? apart : 0;
    const top = [root[0] + side * 0.6 + (hind ? 0 : -0.3), root[1] + root[2] * 0.35] as const;
    const end = [root[0] + side + x + (hind ? -0.6 : 0.2), ground - lift] as const;
    const bend = hind ? -0.9 - lift * 0.35 : 0.2 + lift * 0.45;
    const joint = legOf(top, end, bend);
    const thick = hind ? legs[0] : legs[1];
    const thin = legs[2];
    const chain: Knob[] = [
      [...top, thick],
      [...joint, (thick + thin) / 2.2],
      [...end, thin],
    ];
    const foot = colors[far ? 1 : 0];
    const socks = Math.floor(end[1]) - colors[2];
    model.fill(model.cover([chain]), (y) => (y > socks ? foot : tones[far ? 2 : 1]));
    // Paws and hooves reach a bit to the front.
    const row = Math.floor(end[1]);
    for (let column = Math.floor(end[0] - thin) + 0.5; column <= end[0] + thin + 0.7; column++) {
      if (column >= end[0] - thin) model.set(column, row, foot);
    }
  };

  leg(1);
  leg(3);
  const tail = rig.tail.map(([x, y, radius], index): Knob => {
    const share = index / Math.max(1, rig.tail.length - 1);
    return [hips[0] + x, hips[1] + y - stance.wag * share, radius];
  });
  model.paint(model.cover([tail]), rig.tailTones);
  const last = tail.at(-1);
  const { tip } = rig;
  if (tip !== undefined && last) model.fill(model.cover([[last]]), () => tip);
  const neck: Knob[] = [
    [chest[0], chest[1] - (stance.neck ?? chest[2] - rig.neck[0]), rig.neck[0]],
    [...stance.nape, rig.neck[1]],
  ];
  model.paint(model.cover([[hips, waist, chest], neck]), tones, rig);
  leg(0);
  leg(2);
  model.put(stance.head, ...stance.nape);
  return model.finish(stance.nape[0] - stance.head.joint[0]);
}

/** How much of a step each foot is on the ground. */
const GROUND = { walk: 0.62, run: 0.3 } as const;
/** Short legs would be too fast to be seen. They slide a little instead. */
const SHORTEST = { walk: 11, run: 22 } as const;

/** How far an animal gets with one step of all legs, so that no foot slides over the ground. */
export function strideOf({ reach }: Rig, running: boolean): number {
  const pace = running ? 'run' : 'walk';
  return Math.max(SHORTEST[pace], (2 * reach[running ? 1 : 0]) / GROUND[pace]);
}

/** How far a foot is at a moment of its step: on the ground it goes back, in the air to the front. */
function footAt(phase: number, reach: number, ground: number, lift: number): Foot {
  const turn = ((phase % 1) + 1) % 1;
  if (turn < ground) return { x: reach * (1 - (2 * turn) / ground), lift: 0 };
  const share = (turn - ground) / (1 - ground);
  return { x: -reach * Math.cos(share * Math.PI), lift: Math.sin(share * Math.PI) * lift };
}

const stand = (rig: Rig): Stance => ({
  feet: [still, still, still, still],
  hips: 0,
  chest: 0,
  stretch: 0,
  nape: rig.nape,
  head: rig.head,
  wag: 0,
});

/** One moment of a walk, from 0 to 1: a hind leg, then the front leg of the same side. */
export function walkAt(rig: Rig, phase: number): Picture {
  const foot = (late: number) => footAt(phase - late, rig.reach[0], GROUND.walk, rig.height * 0.11);
  const sway = Math.sin(phase * Math.PI * 4);
  const nod = Math.sin(phase * Math.PI * 4 + 1.2) * 0.6;
  return drawStance(rig, {
    ...stand(rig),
    feet: [foot(0), foot(0.5), foot(0.25), foot(0.75)],
    hips: sway * 0.35,
    chest: -sway * 0.35,
    nape: [rig.nape[0], rig.nape[1] + nod],
    wag: Math.sin(phase * Math.PI * 2),
  });
}

/** One moment of a gallop: both hind legs, a long leap, both front legs, and all legs below the body. */
export function runAt(rig: Rig, phase: number): Picture {
  const foot = (late: number) => footAt(phase - late, rig.reach[1], GROUND.run, rig.height * 0.15);
  const swing = Math.sin(phase * Math.PI * 2);
  const reach = Math.cos((phase - 0.45) * Math.PI * 2);
  return drawStance(rig, {
    ...stand(rig),
    feet: [foot(0), foot(0.08), foot(0.5), foot(0.58)],
    hips: -swing * 0.9,
    chest: swing * 0.9,
    stretch: reach * 1.6,
    nape: [rig.nape[0] + 0.5 + reach * 0.8, rig.nape[1] + 1 - swing * 0.9],
    wag: 2.5 - swing * 1.5,
  });
}

/** A jump at the prey: up with the front legs first, stretched out in the air, and down on them. */
export function leaping(rig: Rig, moment: 0 | 1 | 2): Picture {
  const far = rig.reach[1];
  const high = rig.height * 0.16;
  const foot = (x: number, lift: number): Foot => ({ x: x * far, lift: lift * high });
  const rise = [1, 0, -1][moment] ?? 0;
  const feet = (
    [
      [foot(-0.9, 0), foot(-0.6, 0), foot(0.5, 1.6), foot(0.8, 1.3)],
      [foot(-1.2, 0.7), foot(-0.9, 0.9), foot(1, 0.9), foot(1.2, 0.6)],
      [foot(-0.5, 1.5), foot(-0.2, 1.2), foot(0.9, 0), foot(0.6, 0)],
    ] as const
  )[moment];
  return drawStance(rig, {
    ...stand(rig),
    feet,
    hips: -rise * 1.6,
    chest: rise * 1.6,
    stretch: moment === 1 ? 2 : 0.8,
    nape: [rig.nape[0] + 1, rig.nape[1] + 1.2 - rise * 1.8],
    wag: 2.5 - rise * 1.5,
  });
}

export const standing = (rig: Rig): Picture => drawStance(rig, stand(rig));

/** With its head down. The second picture is the next bite. */
export function eating(rig: Rig, up: number): Picture {
  const { head = rig.head, nape } = rig.bowed;
  return drawStance(rig, {
    ...stand(rig),
    nape: [nape[0], nape[1] - up],
    head,
    chest: -0.5,
    neck: 0,
  });
}

/** On its belly, with its legs below it and its head on the ground. With a deep breath, its back is up. */
export function sleeping(rig: Rig, breath: number): Picture {
  const { head = rig.head, nape, height } = rig.resting;
  const model = new Model(rig.width, height);
  const lie = ([x, , radius]: Knob, more: number): Knob => [
    x,
    height - radius - more,
    radius + more,
  ];
  const [hips, waist, chest] = [lie(rig.hips, 0.5), lie(rig.waist, 0.3), lie(rig.chest, 0)];
  const up = ([x, y, radius]: Knob): Knob => [x, y - breath, radius];
  const body = [
    [hips, waist, chest],
    [up(hips), up(waist), chest],
    [chest, [...nape, rig.neck[1]] as const],
  ];
  model.paint(model.cover(body), rig.tones, { ...rig, belly: rig.tones[2] });
  // Its tail lies around it, and its paws are in front of it.
  const thick = Math.max(...rig.tail.map(([, , radius]) => radius)) * 0.7;
  const root: Knob = [hips[0] - hips[2] + 0.6, height - thick - 0.6, thick];
  const end: Knob = [hips[0] + hips[2] * 0.7, height - thick * 0.9, thick * 0.9];
  model.fill(model.cover([[root, end]]), () => rig.tailTones[0]);
  const { tip } = rig;
  if (tip !== undefined) model.fill(model.cover([[end]]), () => tip);
  for (let x = 0; x < rig.legs[2] * 4; x++) model.set(chest[0] + x, height - 1, rig.feet[0]);
  // The first dark pixel of a head is its eye.
  const eye = head.drawing.findIndex((row) => row.includes('k'));
  const closed = head.drawing.map((row, y) => (y === eye ? row.replace('k', rig.tones[2]) : row));
  model.put({ ...head, drawing: closed }, ...nape);
  return model.finish(nape[0] - head.joint[0]);
}

/** With its head up in the air. */
export function howling(rig: Rig): Picture {
  const { head = rig.head, nape } = rig.raised ?? rig;
  return drawStance(rig, { ...stand(rig), head, nape, wag: -1 });
}

/** On its hind legs: a dog-like one sits, and looks around. */
export function sitting(rig: Rig): Picture {
  const { head = rig.head, nape } = rig.raised ?? rig;
  const low = rig.height - rig.hips[1] - rig.hips[2];
  const seat: Rig = {
    ...rig,
    hips: [rig.hips[0] + 2, rig.hips[1], rig.hips[2]],
    waist: [rig.waist[0], rig.waist[1], rig.waist[2]],
    legs: [0, rig.legs[1], rig.legs[2]],
  };
  return drawStance(seat, { ...stand(seat), hips: -low, chest: 0.6, head, nape, wag: -1 });
}

/** A bear stands up to see further. */
export function upright(rig: Rig): Picture {
  const { height = 0 } = rig.raised ?? {};
  const model = new Model(rig.width, height);
  const [thick, wide] = [rig.legs[0], rig.hips[2]];
  const [x, seat] = [rig.width / 2, height - wide * 1.9];
  const limb = (from: Knob, to: Knob, near: boolean) => {
    model.fill(model.cover([[from, to]]), () => rig.tones[near ? 1 : 2]);
  };
  const shoulders = height - wide * 3.6;
  limb([x + 1.6, seat, thick], [x + 3, height - 1.9, 1.9], false);
  limb([x + 2, shoulders, 2.2], [x + 6.6, shoulders + 4.5, 1.5], false);
  const body: Knob[] = [
    [x - 1, seat, wide * 0.95],
    [x, shoulders + 0.5, wide * 0.78],
  ];
  const nape = [x + 1.2, shoulders - wide * 0.85] as const;
  model.paint(model.cover([body, [body[1] as Knob, [...nape, rig.neck[1]]]]), rig.tones);
  limb([x - 1.6, seat + 1, thick], [x - 1.8, height - 1.9, 1.9], true);
  limb([x, shoulders + 0.6, 2.3], [x + 4.2, shoulders + 6.4, 1.6], true);
  for (const [foot, near] of [
    [x - 1.8, 0],
    [x + 3, 1],
  ] as const) {
    for (let step = -1; step < 3; step++) model.set(foot + step, height - 1, rig.feet[near]);
  }
  model.put(rig.head, ...nape);
  return { ...model.finish(x), top: rig.head.drawing.length };
}
