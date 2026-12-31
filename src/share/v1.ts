import { z } from 'zod';
import {
  Draw,
  Terrain,
  cellCount,
  draw,
  firstGenes,
  firstWind,
  forSpecies,
  inherit,
  tickKey,
  usualMoisture,
  type Genes,
} from '../sim/index.ts';
import { decodeBytes, encodeBytes } from './bytes.ts';

/**
 * What version 1.0.0 wrote into files, links and the browser. It is frozen: later versions have other
 * species and rules, but a world from back then can still be opened. `v1/` has real examples.
 *
 * Only the shape is checked here. After the upgrade, a world is checked like any other one.
 */
export const V1 = {
  version: 1,
  engine: 1,
  species: ['rabbit', 'deer', 'fox', 'wolf'],
  settings: ['growth', 'breeding', 'appetite', 'thirst', 'lifespan', 'arrivals'],
  sizes: ['small', 'medium', 'large'],
  terrainKinds: 7,
} as const;

/** What it did not have. Nobody who made a world back then expects a tornado in it. */
export const NEW_SETTINGS = { disasters: 0 } as const;

const number = z.number();
const text = z.string();
const species = z.enum(V1.species);
const weather = z.enum(['clear', 'rain', 'drought']);
const forFour = <T extends z.ZodType>(type: T) =>
  z.strictObject({ rabbit: type, deer: type, fox: type, wolf: type });

const animalSchema = z.strictObject({
  id: number,
  species,
  mother: number,
  age: number,
  from: number,
  at: number,
  since: number,
  until: number,
  activity: z.enum([
    'idle',
    'wander',
    'forage',
    'graze',
    'pick',
    'toWater',
    'drink',
    'rest',
    'flee',
    'hunt',
    'eat',
    'court',
    'follow',
    'gather',
    'escape',
  ]),
  facing: number,
  food: number,
  water: number,
  rest: number,
  other: number,
  destination: number,
  breedsAt: number,
  huntEnds: number,
  huntsAt: number,
});

const worldSchema = z.strictObject({
  seed: number,
  size: z.enum(V1.sizes),
  settings: z.strictObject({
    growth: number,
    breeding: number,
    appetite: number,
    thirst: number,
    lifespan: number,
    arrivals: number,
  }),
  tick: number,
  terrain: text,
  plants: text,
  fire: text,
  embers: text,
  animals: z.array(animalSchema).max(600),
  nextId: number,
  missingSince: forFour(number),
  weather,
  weatherEnds: number,
  blaze: z.strictObject({ at: number, burnt: number }).nullable(),
});

const noteSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('arrived'), species, count: number }),
  z.strictObject({ kind: z.literal('gone'), species }),
  z.strictObject({ kind: z.literal('firstborn'), species, mother: number }),
  z.strictObject({ kind: z.literal('many'), species, count: number }),
  z.strictObject({ kind: z.literal('young'), mother: number, count: number }),
  z.strictObject({
    kind: z.literal('died'),
    id: number,
    cause: z.enum(['age', 'hunger', 'thirst', 'fire']),
  }),
  z.strictObject({ kind: z.literal('caught'), id: number, hunter: species }),
  z.strictObject({ kind: z.literal('weather'), weather }),
  z.strictObject({ kind: z.literal('fire') }),
  z.strictObject({ kind: z.literal('fireEnded'), count: number }),
]);

const saveSchema = z.strictObject({
  format: z.literal('minik-dunya'),
  version: z.literal(V1.version),
  engine: z.literal(V1.engine),
  name: text,
  start: z.strictObject({ terrain: text, animals: forFour(number) }),
  names: z.array(z.tuple([number, text])),
  world: worldSchema,
  chronicle: z.strictObject({
    entries: z.array(z.strictObject({ tick: number, at: number.nullable(), note: noteSchema })),
    firstborn: z.array(species),
    most: forFour(number),
  }),
  history: z.strictObject({ interval: number, counts: forFour(z.array(number)) }),
});

type OldAnimal = z.infer<typeof animalSchema>;

/**
 * Finds out what version 1 did not keep about animals. It only depends on the world, so that the same
 * file always gives the same families: who has no mother here gets genes of its own, and the young of
 * a living mother take after her.
 */
function findFamilies(animals: readonly OldAnimal[], seed: number) {
  const key = tickKey(seed, 0);
  const known = new Map<number, Genes & { species: string; generation: number }>();
  const young = new Map<number, number>();
  // Mothers come before their young.
  for (const { id, mother, species } of animals) {
    const own = firstGenes(key, id);
    const parent = known.get(mother);
    const genes = parent?.species === species ? inherit(key, id, parent, own) : own;
    // All that is known of a mother who has died is that there was one.
    const generation = mother === 0 ? 1 : (parent?.generation ?? 1) + 1;
    known.set(id, { ...genes, species, generation });
    if (parent) young.set(mother, (young.get(mother) ?? 0) + 1);
  }
  return animals.map((animal) => {
    const { generation, shade, pattern, build } = known.get(animal.id) as Genes & {
      generation: number;
    };
    return { ...animal, generation, young: young.get(animal.id) ?? 0, shade, pattern, build };
  });
}

/** Trees had no nuts. Now they have some, or all of them would look like seedlings. */
function addNuts(world: { seed: number; terrain: string; plants: string }): string {
  const [terrain, plants] = [decodeBytes(world.terrain), decodeBytes(world.plants)];
  // Whatever is wrong with them is found later.
  if (!terrain || plants?.length !== terrain.length) return world.plants;
  const key = tickKey(world.seed, 0);
  return encodeBytes(
    plants.map((amount, at) =>
      terrain[at] === Terrain.tree ? 40 + draw(key, at, Draw.startPlants, 61) : amount,
    ),
  );
}

/** Turns a world of version 1 into one of version 2, or into `null` if it is none. */
export function upgradeSave(data: unknown): object | null {
  const result = saveSchema.safeParse(data);
  if (!result.success) return null;
  const { world, start, chronicle, history } = result.data;
  const nothing = encodeBytes(new Uint8Array(cellCount(world.size)));
  const samples = history.counts.rabbit.length;
  return {
    ...result.data,
    version: 2,
    engine: 2,
    start: { ...start, animals: { ...forSpecies(() => 0), ...start.animals } },
    chronicle: { ...chronicle, most: { ...forSpecies(() => 0), ...chronicle.most } },
    history: {
      ...history,
      counts: { ...forSpecies(() => new Array<number>(samples).fill(0)), ...history.counts },
    },
    world: {
      ...world,
      settings: { ...world.settings, ...NEW_SETTINGS },
      // Animals live twice as long now. This way, nobody gets younger or older.
      animals: findFamilies(world.animals, world.seed).map((animal) => ({
        ...animal,
        age: animal.age * 2,
      })),
      // The new species were not there. If animals may arrive, they come some time later.
      missingSince: { ...forSpecies(() => -1), ...world.missingSince },
      plants: addNuts(world),
      dug: nothing,
      // The season follows from the tick. Nothing is frozen yet.
      ...firstWind(world.seed),
      moisture: usualMoisture(world.tick),
      snow: 0,
      ice: nothing,
      disaster: null,
      quietUntil: 0,
      flood: nothing,
      cracks: nothing,
    },
  };
}
