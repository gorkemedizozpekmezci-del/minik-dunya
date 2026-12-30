import { z } from 'zod';
import {
  ENGINE_VERSION,
  SETTING_NAMES,
  SPECIES,
  TERRAIN_KINDS,
  cellCount,
  type WorldSetup,
} from '../sim/index.ts';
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

/**
 * The start of a world in the part of an address that never leaves the browser:
 *
 *     #world=format.map.engine.size.seed.settings.animals
 *
 * It ends with a digit, because some apps leave out other characters at the end of a link.
 */
const START = '#world=';
const FORMAT = 1;
const PARTS = 7;
/** Not even the most colorful map gets this long. */
const MAX_LENGTH = 12_000;

const setupSchema = z.strictObject({
  seed: seedSchema,
  size: sizeSchema,
  settings: settingsSchema,
  animals: countsSchema,
});

export async function writeLink(setup: WorldSetup): Promise<string> {
  const { terrain, size, seed, settings, animals } = setup;
  const map = encodeBytes(await pack(terrain));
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
export async function readLink(hash: string): Promise<Reading<WorldSetup> | null> {
  if (!isLink(hash)) return null;
  if (hash.length > MAX_LENGTH) return failed('large');
  const parts = hash.slice(START.length).split('.', PARTS + 1);
  const [format, map = '', engine, size, seed, settings, animals] = parts;
  const versions = [format, engine].map((version) => versionSchema.safeParse(toNumber(version)));
  if (versions[0]?.success && versions[0].data > FORMAT) return failed('newer');
  if (parts.length !== PARTS || !versions.every(({ success }) => success)) return failed('broken');
  if ((versions[1]?.data ?? 0) > ENGINE_VERSION) return failed('newer');

  const setup = setupSchema.safeParse({
    seed: toNumber(seed),
    size,
    settings: toRecord(SETTING_NAMES, settings),
    animals: toRecord(SPECIES, animals),
  });
  const packed = decodeBytes(map);
  if (!setup.success || !packed) return failed('broken');
  const cells = cellCount(setup.data.size);
  const terrain = await unpack(packed, cells);
  if (terrain?.length !== cells || terrain.some((kind) => kind >= TERRAIN_KINDS)) {
    return failed('broken');
  }
  return { ok: true, value: { ...setup.data, terrain } };
}
