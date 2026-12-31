import { useEffect, useRef } from 'react';
import { TERRAIN_COLORS } from '../view/ground.ts';
import { getSprites, typical, type Dressed } from '../view/sprites.ts';
import {
  TRAITS,
  Terrain,
  WORLD_SIZES,
  type GroundBrush,
  type Species,
  type WorldSetup,
} from '../sim/index.ts';

function drawAnimal(
  context: CanvasRenderingContext2D,
  who: Dressed,
  left: number,
  top: number,
): void {
  const { atlas, animal } = getSprites();
  const { x, y, width, height } = animal(who, 'stand', 1);
  context.drawImage(atlas, x, y, width, height, left, top, width, height);
}

/** Flocks look like flocks. */
const GROUPS = {
  one: [[0, 0]],
  flock: [
    [7, 0],
    [0, 4],
    [10, 6],
  ],
} as const;

/** An animal at the size of its drawing, without any background. */
export function AnimalIcon({ species }: { species: Species }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const { width, height } = getSprites().animal(typical(species), 'stand', 1);
    const places = GROUPS[TRAITS[species].flock ? 'flock' : 'one'];
    context.canvas.width = width + Math.max(...places.map(([x]) => x));
    context.canvas.height = height + Math.max(...places.map(([, y]) => y));
    for (const [x, y] of places) drawAnimal(context, typical(species), x, y);
  }, [species]);
  return <canvas ref={ref} aria-hidden="true" className="[image-rendering:pixelated]" />;
}

const GROUND_ICON = 24;
/** A piece of the ground, with what stands on it. */
export function GroundIcon({ ground }: { ground: GroundBrush }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const { atlas, plants } = getSprites();
    const { trees, bushes, rocks } = plants.plain;
    const standing = { tree: trees.linden.green, bush: bushes[0]?.at(-1), rock: rocks[0] };
    const sprite = ground in standing ? standing[ground as keyof typeof standing] : undefined;
    context.fillStyle = TERRAIN_COLORS[sprite ? Terrain.meadow : Terrain[ground]] ?? '';
    context.fillRect(0, 0, GROUND_ICON, GROUND_ICON);
    if (!sprite) return;
    const { x, y, width, height } = sprite;
    const [left, top] = [width, height].map((side) => Math.floor((GROUND_ICON - side) / 2));
    context.drawImage(atlas, x, y, width, height, left ?? 0, top ?? 0, width, height);
  }, [ground]);
  return (
    <canvas
      ref={ref}
      width={GROUND_ICON}
      height={GROUND_ICON}
      aria-hidden="true"
      className="size-6 rounded-sm border border-field [image-rendering:pixelated]"
    />
  );
}

/** The drawing of an animal on a piece of the ground where it lives. */
export function Portrait({ species, adult, shade, pattern, build }: Dressed) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const who = { species, adult, shade, pattern, build };
    const { width, height } = getSprites().animal(who, 'stand', 1);
    const { lives, flock } = TRAITS[species];
    context.fillStyle = TERRAIN_COLORS[lives === 'water' ? Terrain.water : Terrain.meadow] ?? '';
    context.fillRect(0, 0, 25, 20);
    if (!flock) {
      drawAnimal(context, who, Math.round((25 - width) / 2), 18 - height);
      return;
    }
    for (const [x, y] of GROUPS.flock) drawAnimal(context, who, x + 4, y + 4);
  }, [species, adult, shade, pattern, build]);
  return (
    <canvas
      ref={ref}
      width={25}
      height={20}
      aria-hidden="true"
      className="h-12 w-15 rounded-md [image-rendering:pixelated]"
    />
  );
}

/** A map from high above: one pixel for each cell. */
export function MapPreview({
  map: { terrain, size },
}: {
  map: Pick<WorldSetup, 'terrain' | 'size'>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { width, height } = WORLD_SIZES[size];
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    terrain.forEach((kind, at) => {
      context.fillStyle = TERRAIN_COLORS[kind] ?? '';
      context.fillRect(at % width, Math.floor(at / width), 1, 1);
    });
  }, [terrain, width]);
  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      aria-hidden="true"
      className="aspect-[8/5] w-full rounded-md [image-rendering:pixelated]"
    />
  );
}
