import { describe, expect, it } from 'vitest';
import { countAnimals, restoreWorld, stepWorld, takeSnapshot, type Species } from '../sim/index.ts';
import { NEW_WORLDS, readyWorld } from '../worlds/index.ts';
import { readLink, writeLink } from './link.ts';
import { newSave, readFile, readSave, toSaveData } from './save.ts';
import file from './v2/file.json?raw';
import linksText from './v2/links.json?raw';

/** Made with the code of version 2.0.0. Never change them: they are what users have. */
const EXAMPLES = [
  [file, 'd94d9c1609b39ecd736fee8b1161573665c88b7da32c7e9754aac45548112edd'],
  [linksText, '9142b6925751aa8ec37c0305750dfcd8c9b6a558c1cd81129f346503df9039b6'],
] as const;
/** `after` is how that version went on with the world of the file. */
const links = JSON.parse(linksText) as {
  start: string;
  after: { ticks: number; tick: number; hash: string; counts: Record<Species, number> };
};

const toBase64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
async function hashOf(text: string): Promise<string> {
  const code = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(code), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('a world of version 2.0.0', () => {
  it('is tested with examples that never change', async () => {
    for (const [text, hash] of EXAMPLES) expect(await hashOf(text)).toBe(hash);
  });

  it('is opened from a file with all that was in it, in the middle of a flood', () => {
    const reading = readFile(file);
    if (!reading.ok) throw new Error(reading.problem);
    const { value } = reading;
    expect(value.name).toBe('Eski adalar');
    expect(value.names.get(3)).toBe('Pamuk');
    expect(value.world).toMatchObject({ size: 'large', tick: 760, disaster: { kind: 'flood' } });
    // Nothing but the number of the format is different when it is saved again.
    const before = JSON.parse(file) as object;
    expect(before).toMatchObject({ version: 2 });
    expect(toSaveData(value)).toEqual({ ...before, version: 3 });
  });

  it('goes on exactly as it would have gone on there', async () => {
    const reading = readFile(file);
    if (!reading.ok) throw new Error(reading.problem);
    const world = restoreWorld(reading.value.world);
    const { ticks, tick, hash, counts } = links.after;
    for (let i = 0; i < ticks; i++) stepWorld(world);
    expect(world.tick).toBe(tick);
    expect(countAnimals(world)).toEqual(counts);
    const text = JSON.stringify(takeSnapshot(world), (_, value: unknown) =>
      value instanceof Uint8Array ? toBase64(value) : value,
    );
    expect(await hashOf(text)).toBe(hash);
  });

  it('starts from a link with the same map and the same animals', async () => {
    expect(await readLink(links.start)).toEqual({
      ok: true,
      value: { setup: readyWorld('islands', 20270101), old: false },
    });
  });
});

describe('a world of this version', () => {
  it('has a format that 2.0.0 calls newer, and not broken', async () => {
    for (const id of NEW_WORLDS) {
      const setup = readyWorld(id, 5);
      const link = await writeLink(setup);
      expect(link).toMatch(new RegExp(`^#world=3\\.${id}\\.2\\.`));
      expect(await readLink(link)).toEqual({ ok: true, value: { setup, old: false } });
      const data = toSaveData(newSave(id, setup));
      expect(data.version).toBe(3);
      expect(readSave(JSON.parse(JSON.stringify(data)))).toMatchObject({ ok: true });
    }
  });
});
