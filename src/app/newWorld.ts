import { readyWorld, type NewWorldId } from '../worlds/index.ts';

/** A new world on the same map is another story every time. */
export const newWorld = (id: NewWorldId) => readyWorld(id, Math.floor(Math.random() * 2 ** 32));
