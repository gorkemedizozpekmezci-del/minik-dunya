import type { AnimalView } from '../live/frame.ts';
import { CELL } from './camera.ts';

export interface Motion {
  /** Where the feet are, in pixels of the art. */
  x: number;
  y: number;
  moving: boolean;
  /** How much of the step is done, from 0 to 1. */
  progress: number;
}

/** Where an animal is at a time between two ticks. */
export function placeAnimal(animal: AnimalView, time: number, width: number, into: Motion): Motion {
  const { from, at, since, until, id } = animal;
  const moving = from !== at && time < until;
  const progress = from === at ? 0 : Math.min(1, Math.max(0, (time - since) / (until - since)));
  const [fromX, fromY] = [from % width, Math.floor(from / width)];
  const [atX, atY] = [at % width, Math.floor(at / width)];
  // Everyone keeps to another part of the cells, so that nobody sees the grid.
  const aside = ((id * 7) % 9) - 4;
  const below = ((id * 5) % 7) - 3;
  into.x = (fromX + (atX - fromX) * progress + 0.5) * CELL + aside;
  into.y = (fromY + (atY - fromY) * progress + 0.75) * CELL + below;
  into.moving = moving;
  into.progress = progress;
  return into;
}
