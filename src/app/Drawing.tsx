import { useEffect, useRef } from 'react';
import { TERRAIN_COLORS } from '../view/ground.ts';
import { getSprites } from '../view/sprites.ts';
import {
  Terrain,
  WORLD_SIZES,
  type GroundBrush,
  type Species,
  type WorldSetup,
} from '../sim/index.ts';

function drawAnimal(
  context: CanvasRenderingContext2D,
  species: Species,
  adult: boolean,
  left: number,
  top: number,
): void {
  const { atlas, animal } = getSprites();
  const { x, y, width, height } = animal(species, adult, 'stand', 1);
  context.drawImage(atlas, x, y, width, height, left, top, width, height);
}

/** An animal at the size of its drawing, without any background. */
export function AnimalIcon({ species }: { species: Species }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const { width, height } = getSprites().animal(species, true, 'stand', 1);
    context.canvas.width = width;
    context.canvas.height = height;
    drawAnimal(context, species, true, 0, 0);
  }, [species]);
  return <canvas ref={ref} aria-hidden="true" className="[image-rendering:pixelated]" />;
}

/** A piece of the ground, with what stands on it. */
export function GroundIcon({ ground }: { ground: GroundBrush }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const { atlas, trees, bushes, rock } = getSprites();
    const standing = { tree: trees[0], bush: bushes.at(-1), rock };
    const sprite = ground in standing ? standing[ground as keyof typeof standing] : undefined;
    context.fillStyle = TERRAIN_COLORS[sprite ? Terrain.meadow : Terrain[ground]] ?? '';
    context.fillRect(0, 0, 20, 20);
    if (!sprite) return;
    const { x, y, width, height } = sprite;
    const [left, top] = [Math.floor((20 - width) / 2), Math.floor((20 - height) / 2)];
    context.drawImage(atlas, x, y, width, height, left, top, width, height);
  }, [ground]);
  return (
    <canvas
      ref={ref}
      width={20}
      height={20}
      aria-hidden="true"
      className="size-6 rounded-sm border border-field [image-rendering:pixelated]"
    />
  );
}

/** The drawing of an animal on a piece of meadow. */
export function Portrait({ species, adult }: { species: Species; adult: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const { width, height } = getSprites().animal(species, adult, 'stand', 1);
    context.fillStyle = '#84a852';
    context.fillRect(0, 0, 25, 20);
    drawAnimal(context, species, adult, Math.round((25 - width) / 2), 18 - height);
  }, [species, adult]);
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
