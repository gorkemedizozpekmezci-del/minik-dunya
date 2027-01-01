import { z } from 'zod';
import {
  ENGINE_VERSION,
  SETTING_NAMES,
  SPECIES,
  TERRAIN_KINDS,
  WORLD_SIZES,
  cellCount,
  forSpecies,
  type WorldSetup,
} from '../sim/index.ts';
import { findWorld, isWorldId, readyTerrain } from '../worlds/index.ts';
import { decodeBytes, encodeBytes, pack, unpack } from './bytes.ts';
import {
  countsSchema,
  failed,
  seedSchema,
  settingsSchema,
  sizeSchema,
  versionSchema,
  type Reading,
} from './schema.ts';
import { NEW_SETTINGS, V1 } from './v1.ts';

/**
 * The start of a world in the part of an address that never leaves the browser:
 *
 *     #world=format.map.engine.size.seed.settings.animals
 *
 * The map is all of its cells, or the name of a ready-made one. Some apps cut off long links. It ends
 * with a digit, because some of them also leave out other characters at the end.
 */
const START = '#world=';
/** The one of 2.0.0 was 2. It did not know all sizes and maps, but is read in the same way. */
const FORMAT = 3;
const PARTS = 7;
/** Not even the most colorful map gets this long. */
const MAX_LENGTH = 24_000;

/** The start of a world that someone has shared. */
export interface Shared {
  setup: WorldSetup;
  /** From an older version: the same start, but the rules have changed since then. */
  old: boolean;
}

const setupSchema = z.strictObject({
  seed: seedSchema,
  size: sizeSchema,
  settings: settingsSchema,
  animals: countsSchema,
});

/** What a link of this version is made of. */
const NOW = {
  species: SPECIES,
  settings: SETTING_NAMES,
  sizes: Object.keys(WORLD_SIZES),
  terrainKinds: TERRAIN_KINDS,
};

export async function writeLink(setup: WorldSetup): Promise<string> {
  const { terrain, size, seed, settings, animals } = setup;
  const map = findWorld(size, terrain) ?? encodeBytes(await pack(terrain));
  const parts = [
    FORMAT,
    map,
    ENGINE_VERSION,
    size,
    seed,
    SETTING_NAMES.map((name) => settings[name]).join('-'),
    SPECIES.map((species) => animals[species]).join('-'),
  ];
  return START + parts.join('.');
}

export const isLink = (hash: string): boolean => hash.startsWith(START);

/** Only plain digits. `Number` would also take spaces, signs and other ways to write a number. */
const toNumber = (text = '') => (/^(0|[1-9]\d{0,9})$/.test(text) ? Number(text) : Number.NaN);

/** Names a list of numbers. A list of another length gets a name that is not allowed. */
function toRecord(names: readonly string[], list = ''): Record<string, number> {
  const numbers = list.split('-', names.length + 1);
  return Object.fromEntries(
    Array.from({ length: Math.max(names.length, numbers.length) }, (_, index) => [
      names[index] ?? 'more',
      toNumber(numbers[index]),
    ]),
  );
}

/** Reads the end of an address. It is `null` if that is not about a world at all. */
export async function readLink(hash: string): Promise<Reading<Shared> | null> {
  if (!isLink(hash)) return null;
  if (hash.length > MAX_LENGTH) return failed('large');
  const parts = hash.slice(START.length).split('.', PARTS + 1);
  const [format, map = '', engine, size, seed, settings, animals] = parts;
  const versions = [format, engine].map((version) => versionSchema.safeParse(toNumber(version)));
  if (versions[0]?.success && versions[0].data > FORMAT) return failed('newer');
  if (parts.length !== PARTS || !versions.every(({ success }) => success)) return failed('broken');
  if ((versions[1]?.data ?? 0) > ENGINE_VERSION) return failed('newer');

  const old = versions[0]?.data === V1.version;
  // Each format was only ever written together with one engine.
  if (versions[1]?.data !== (old ? V1.engine : ENGINE_VERSION)) return failed('broken');
  const words = old ? V1 : NOW;
  const setup = setupSchema.safeParse({
    seed: toNumber(seed),
    size: (words.sizes as readonly (string | undefined)[]).includes(size) ? size : undefined,
    settings: { ...(old && NEW_SETTINGS), ...toRecord(words.settings, settings) },
    // Nobody was there of a species that did not exist yet.
    animals: { ...(old && forSpecies(() => 0)), ...toRecord(words.species, animals) },
  });
  if (!setup.success) return failed('broken');
  const cells = cellCount(setup.data.size);
  const terrain = !old && isWorldId(map) ? readyTerrain(map) : await readMap(map, cells);
  if (terrain?.length !== cells || terrain.some((kind) => kind >= words.terrainKinds)) {
    return failed('broken');
  }
  return { ok: true, value: { setup: { ...setup.data, terrain }, old } };
}

async function readMap(code: string, cells: number): Promise<Uint8Array | null> {
  const packed = decodeBytes(code);
  return packed && unpack(packed, cells);
}
