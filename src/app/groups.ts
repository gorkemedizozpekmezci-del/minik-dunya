import { SPECIES, TRAITS, type Species } from '../sim/index.ts';

/** The species by where they live, as they stand next to each other everywhere in the app. */
export const LIVING = {
  land: SPECIES.filter((species) => TRAITS[species].lives === 'land'),
  air: SPECIES.filter((species) => TRAITS[species].lives === 'air'),
  water: SPECIES.filter((species) => ['water', 'shore'].includes(TRAITS[species].lives)),
} as const satisfies Record<string, readonly Species[]>;

export type Living = keyof typeof LIVING;
export const LIVINGS = Object.keys(LIVING) as Living[];
