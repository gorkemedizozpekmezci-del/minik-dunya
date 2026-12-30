export const SPECIES = ['rabbit', 'deer', 'fox', 'wolf'] as const;
export type Species = (typeof SPECIES)[number];

/** Something for each species. */
export function forSpecies<T>(make: (species: Species) => T): Record<Species, T> {
  return Object.fromEntries(SPECIES.map((species) => [species, make(species)])) as Record<
    Species,
    T
  >;
}

export interface SpeciesTraits {
  /** In ticks, see `TICKS_PER_YEAR`. */
  lifespan: number;
  adultAge: number;
  /** What an adult uses up in a tick, out of `FULL`. */
  hunger: number;
  thirst: number;
  tiredness: number;
  /** Ticks for a step to the next cell. */
  walk: number;
  run: number;
  /** In cells. */
  sight: number;
  /** An animal looks for food when it has less than this. */
  hungry: number;
  maxLitter: number;
  /** Ticks from one litter to the next. */
  breedingPause: number;
  /** There are no young where more than so many of the same species live so close together. */
  crowd: { reach: number; count: number };
  /** What it eats. Prey that is worth more to it comes first. */
  grass: boolean;
  berries: boolean;
  prey: readonly Species[];
  /** How many hunters it feeds. */
  serves: number;
  /** Whether adults stay close to others of their species. */
  herd: boolean;
  /** So many arrive together, after the species was gone for so many ticks. */
  arrival: { count: number; pause: number };
}

export const TRAITS: Record<Species, SpeciesTraits> = {
  rabbit: {
    lifespan: 3000,
    adultAge: 400,
    hunger: 11,
    thirst: 9,
    tiredness: 4,
    walk: 5,
    run: 3,
    sight: 5,
    hungry: 6000,
    maxLitter: 3,
    breedingPause: 500,
    crowd: { reach: 6, count: 6 },
    grass: true,
    berries: false,
    prey: [],
    serves: 1,
    herd: false,
    arrival: { count: 8, pause: 150 },
  },
  deer: {
    lifespan: 5400,
    adultAge: 800,
    hunger: 8,
    thirst: 7,
    tiredness: 4,
    walk: 5,
    run: 3,
    sight: 8,
    hungry: 6000,
    maxLitter: 1,
    breedingPause: 900,
    crowd: { reach: 8, count: 6 },
    grass: true,
    berries: true,
    prey: [],
    serves: 4,
    herd: true,
    arrival: { count: 6, pause: 400 },
  },
  fox: {
    lifespan: 5400,
    adultAge: 700,
    hunger: 5,
    thirst: 7,
    tiredness: 4,
    walk: 5,
    run: 3,
    sight: 9,
    hungry: 6500,
    maxLitter: 2,
    breedingPause: 1500,
    crowd: { reach: 16, count: 3 },
    grass: false,
    berries: true,
    prey: ['rabbit'],
    serves: 1,
    herd: false,
    arrival: { count: 4, pause: 800 },
  },
  wolf: {
    lifespan: 6600,
    adultAge: 900,
    hunger: 4,
    thirst: 6,
    tiredness: 4,
    walk: 5,
    run: 3,
    sight: 11,
    hungry: 6500,
    maxLitter: 3,
    breedingPause: 2000,
    crowd: { reach: 22, count: 4 },
    grass: false,
    berries: false,
    prey: ['deer', 'rabbit'],
    serves: 1,
    herd: true,
    arrival: { count: 4, pause: 1200 },
  },
};

/** Whom each species runs from. */
export const HUNTERS: Record<Species, readonly Species[]> = forSpecies((species) =>
  SPECIES.filter((other) => TRAITS[other].prey.includes(species)),
);
