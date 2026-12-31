import { Draw, draw } from './random.ts';

/**
 * What an animal gets from its parents, and how many kinds of each there are. It only changes how
 * animals look. Nobody lives longer or runs faster because of it.
 */
export const GENES = {
  /** The color of the fur, from light to dark. */
  shade: 5,
  /** Plain, or with one of two kinds of marks. */
  pattern: 3,
  /** Small, usual or large. */
  build: 3,
} as const;
export type Genes = Record<keyof typeof GENES, number>;
export const GENE_NAMES = Object.keys(GENES) as (keyof typeof GENES)[];

/** One out of so many genes is a little darker, larger or otherwise different from the parents. */
const CHANGES = 12;

const forGenes = (make: (kinds: number, index: number, name: keyof Genes) => number): Genes =>
  Object.fromEntries(
    GENE_NAMES.map((name, index) => [name, make(GENES[name], index, name)]),
  ) as Genes;

/** The genes of an animal without parents in this world. Those in the middle are the most common. */
export function firstGenes(key: number, id: number): Genes {
  return forGenes((kinds, index) => {
    const who = (id * GENE_NAMES.length + index) * 3;
    const part = (which: number, bound: number) => draw(key, who + which, Draw.genes, bound);
    return Math.trunc((part(0, kinds) + part(1, kinds) + part(2, 2)) / 2);
  });
}

/** Each gene comes from the mother or from the father, and sometimes it changes by one step. */
export function inherit(key: number, id: number, mother: Genes, father: Genes): Genes {
  return forGenes((kinds, index, name) => {
    const who = id * GENE_NAMES.length + index;
    const parent = draw(key, who, Draw.parent, 2) === 0 ? mother : father;
    const change = draw(key, who, Draw.mutation, CHANGES * 2);
    const step = change === 0 ? 1 : change === 1 ? -1 : 0;
    return Math.min(kinds - 1, Math.max(0, parent[name] + step));
  });
}
