export const SPECIES = [
  'rabbit',
  'squirrel',
  'deer',
  'boar',
  'fox',
  'wolf',
  'bear',
  'songbird',
  'hawk',
  'owl',
  'fish',
  'duck',
  'frog',
] as const;
export type Species = (typeof SPECIES)[number];

/** Something for each species. */
export function forSpecies<T>(make: (species: Species) => T): Record<Species, T> {
  return Object.fromEntries(SPECIES.map((species) => [species, make(species)])) as Record<
    Species,
    T
  >;
}

/**
 * Where a species can be: on the ground and on ice, in the water and below the ice, on the ground and
 * in the water, or everywhere. See `habitat.ts`.
 */
export type Habitat = 'land' | 'water' | 'shore' | 'air';

export interface SpeciesTraits {
  /** In ticks, see `TICKS_PER_DAY`. */
  lifespan: number;
  adultAge: number;
  /** What an adult uses up in a tick, out of `FULL`. */
  hunger: number;
  /** 0 for those who find enough water in what they eat. */
  thirst: number;
  tiredness: number;
  /** When it is asleep more easily. */
  sleeps: 'night' | 'day';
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
  /**
   * How much of a full world it may take, in percent. All of them together leave some room. So no
   * species can take the place of another one, however fast it has young.
   */
  share: number;
  lives: Habitat;
  /** What it eats. Prey that is worth more to it comes first. */
  grass: boolean;
  berries: boolean;
  nuts: boolean;
  /** What grows in the water where it is. */
  waterPlants: boolean;
  /** Insects over the water around it. There are more of them where more grows in the water. */
  insects: boolean;
  /** Mice in high grass. They are too few to get full of them. */
  mice: boolean;
  prey: readonly Species[];
  /** Of these, it only hunts the young. */
  youngPrey: readonly Species[];
  /** It hunts when it has less food than this. */
  huntsBelow: number;
  /** Only its young are hunted. */
  strong: boolean;
  /** Whether it is safe next to a tree, lives there and hides nuts. */
  climbs: boolean;
  /** Whether it digs for its food in meadows. */
  digs: boolean;
  /** Whether it spreads seeds, from which flowers and bushes come up. */
  sows: boolean;
  /** Whether it sleeps through the winter. */
  hibernates: boolean;
  /**
   * Whether each of them is a whole flock or shoal, which is counted, followed and hunted as one. It
   * needs no other one to have young: a part of it goes its own way.
   */
  flock: boolean;
  /** How many hunters it feeds. */
  serves: number;
  /** Whether adults stay close to others of their species. */
  herd: boolean;
  /** So many arrive together, after the species was gone for so many ticks. */
  arrival: { count: number; pause: number };
}

/** What most species have in common. */
const USUAL = {
  thirst: 0,
  tiredness: 4,
  sleeps: 'night',
  lives: 'land',
  grass: false,
  berries: false,
  nuts: false,
  waterPlants: false,
  insects: false,
  mice: false,
  prey: [],
  youngPrey: [],
  huntsBelow: 0,
  serves: 1,
  strong: false,
  climbs: false,
  digs: false,
  sows: false,
  hibernates: false,
  flock: false,
  herd: false,
} as const satisfies Partial<SpeciesTraits>;

export const TRAITS: Record<Species, SpeciesTraits> = {
  rabbit: {
    ...USUAL,
    lifespan: 6000,
    adultAge: 600,
    hunger: 11,
    thirst: 9,
    walk: 5,
    run: 3,
    sight: 5,
    hungry: 6000,
    maxLitter: 3,
    breedingPause: 430,
    crowd: { reach: 6, count: 6 },
    share: 32,
    grass: true,
    arrival: { count: 8, pause: 150 },
  },
  squirrel: {
    ...USUAL,
    lifespan: 7200,
    adultAge: 700,
    hunger: 7,
    thirst: 8,
    walk: 4,
    run: 3,
    sight: 7,
    hungry: 6000,
    maxLitter: 2,
    breedingPause: 1000,
    crowd: { reach: 7, count: 4 },
    share: 11,
    nuts: true,
    climbs: true,
    arrival: { count: 6, pause: 300 },
  },
  deer: {
    ...USUAL,
    lifespan: 10800,
    adultAge: 1500,
    hunger: 8,
    thirst: 7,
    walk: 5,
    run: 3,
    sight: 8,
    hungry: 6000,
    maxLitter: 1,
    breedingPause: 1500,
    crowd: { reach: 8, count: 6 },
    share: 16,
    grass: true,
    berries: true,
    serves: 4,
    herd: true,
    arrival: { count: 6, pause: 400 },
  },
  boar: {
    ...USUAL,
    lifespan: 12000,
    adultAge: 1500,
    hunger: 7,
    thirst: 7,
    sleeps: 'day',
    walk: 5,
    run: 3,
    sight: 8,
    hungry: 6000,
    maxLitter: 2,
    breedingPause: 4200,
    crowd: { reach: 12, count: 4 },
    share: 6,
    grass: true,
    berries: true,
    nuts: true,
    serves: 3,
    strong: true,
    digs: true,
    herd: true,
    arrival: { count: 5, pause: 600 },
  },
  fox: {
    ...USUAL,
    lifespan: 10800,
    adultAge: 1300,
    hunger: 5,
    thirst: 7,
    sleeps: 'day',
    walk: 5,
    run: 3,
    sight: 9,
    hungry: 6500,
    maxLitter: 2,
    breedingPause: 3600,
    crowd: { reach: 16, count: 3 },
    share: 5,
    berries: true,
    prey: ['rabbit', 'squirrel', 'duck'],
    huntsBelow: 6500,
    arrival: { count: 4, pause: 800 },
  },
  wolf: {
    ...USUAL,
    lifespan: 13200,
    adultAge: 1700,
    hunger: 4,
    thirst: 6,
    sleeps: 'day',
    walk: 5,
    run: 3,
    sight: 11,
    hungry: 6500,
    maxLitter: 3,
    breedingPause: 3900,
    crowd: { reach: 22, count: 3 },
    share: 5,
    prey: ['deer', 'boar', 'rabbit'],
    huntsBelow: 6500,
    herd: true,
    arrival: { count: 4, pause: 1200 },
  },
  bear: {
    ...USUAL,
    lifespan: 28800,
    adultAge: 3000,
    hunger: 4,
    thirst: 5,
    walk: 6,
    run: 3,
    sight: 10,
    hungry: 6000,
    maxLitter: 2,
    breedingPause: 7500,
    crowd: { reach: 20, count: 3 },
    share: 2,
    grass: true,
    berries: true,
    prey: ['fish', 'deer', 'boar'],
    huntsBelow: 5200,
    strong: true,
    hibernates: true,
    arrival: { count: 3, pause: 1500 },
  },
  songbird: {
    ...USUAL,
    lifespan: 6000,
    adultAge: 600,
    hunger: 6,
    walk: 3,
    run: 2,
    sight: 7,
    hungry: 6000,
    maxLitter: 1,
    breedingPause: 900,
    crowd: { reach: 9, count: 3 },
    share: 6,
    lives: 'air',
    grass: true,
    berries: true,
    sows: true,
    flock: true,
    arrival: { count: 4, pause: 250 },
  },
  hawk: {
    ...USUAL,
    lifespan: 14400,
    adultAge: 1800,
    hunger: 4,
    walk: 3,
    run: 2,
    sight: 10,
    hungry: 6500,
    maxLitter: 2,
    breedingPause: 3200,
    crowd: { reach: 18, count: 3 },
    share: 2,
    lives: 'air',
    mice: true,
    prey: ['songbird', 'squirrel', 'rabbit'],
    huntsBelow: 6500,
    arrival: { count: 3, pause: 1000 },
  },
  owl: {
    ...USUAL,
    lifespan: 14400,
    adultAge: 1800,
    hunger: 4,
    sleeps: 'day',
    walk: 3,
    run: 2,
    sight: 10,
    hungry: 6500,
    maxLitter: 2,
    breedingPause: 2600,
    crowd: { reach: 18, count: 3 },
    share: 2,
    lives: 'air',
    mice: true,
    prey: ['frog', 'squirrel'],
    youngPrey: ['rabbit'],
    huntsBelow: 6500,
    arrival: { count: 3, pause: 1100 },
  },
  fish: {
    ...USUAL,
    lifespan: 7200,
    adultAge: 800,
    hunger: 5,
    walk: 4,
    run: 3,
    sight: 5,
    hungry: 6000,
    maxLitter: 1,
    breedingPause: 1100,
    crowd: { reach: 6, count: 4 },
    share: 6,
    lives: 'water',
    waterPlants: true,
    flock: true,
    arrival: { count: 4, pause: 200 },
  },
  duck: {
    ...USUAL,
    lifespan: 8400,
    adultAge: 1000,
    hunger: 6,
    walk: 5,
    run: 3,
    sight: 7,
    hungry: 6000,
    maxLitter: 3,
    breedingPause: 2400,
    crowd: { reach: 8, count: 5 },
    share: 4,
    lives: 'shore',
    grass: true,
    waterPlants: true,
    youngPrey: ['fish'],
    herd: true,
    arrival: { count: 5, pause: 450 },
  },
  frog: {
    ...USUAL,
    lifespan: 6000,
    adultAge: 700,
    hunger: 6,
    walk: 5,
    run: 3,
    sight: 5,
    hungry: 6000,
    maxLitter: 3,
    breedingPause: 1500,
    crowd: { reach: 6, count: 4 },
    share: 3,
    lives: 'shore',
    insects: true,
    hibernates: true,
    arrival: { count: 6, pause: 350 },
  },
};

export const preyOf = (species: Species): readonly Species[] => [
  ...TRAITS[species].prey,
  ...TRAITS[species].youngPrey,
];

/** Whether a species has nothing but its prey. */
export function onlyHunts(species: Species): boolean {
  const { grass, berries, mice, waterPlants } = TRAITS[species];
  return preyOf(species).length > 0 && !grass && !berries && !mice && !waterPlants;
}

/** Whom each species runs from. */
export const HUNTERS: Record<Species, readonly Species[]> = forSpecies((species) =>
  SPECIES.filter((other) => preyOf(other).includes(species)),
);

/** Those who live on prey, and not only from time to time. */
export const isHunter = (species: Species): boolean =>
  TRAITS[species].prey.length > 0 && !TRAITS[species].grass;
