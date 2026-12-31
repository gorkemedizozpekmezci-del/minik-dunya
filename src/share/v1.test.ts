import { describe, expect, it } from 'vitest';
import {
  SEEDLING,
  SPECIES,
  Terrain,
  countAnimals,
  forSpecies,
  restoreWorld,
  stepWorld,
  applyAction,
} from '../sim/index.ts';
import { passDisaster } from '../sim/disasters.ts';
import { tickKey } from '../sim/random.ts';
import { findFaults } from '../sim/testing.ts';
import { readyWorld } from '../worlds/index.ts';
import { decodeBytes } from './bytes.ts';
import { readLink, writeLink } from './link.ts';
import { readFile, readSave, toSaveData, type SaveData } from './save.ts';
import { V1 } from './v1.ts';
import file from './v1/file.json?raw';
import linksText from './v1/links.json?raw';
import rowsText from './v1/rows.json?raw';

/** Made with the real version 1.0.0 in a browser. Never change them: they are what users have. */
const EXAMPLES = [
  [file, '23f43a0a7261802c15613d87c9841b7837e090af79fa4a666128adf295835efe'],
  [linksText, '9be5f40ef8b70045037e7c09d900c4605549752cbcd4cc47f213bdef2a99f23c'],
  [rowsText, '51a60eeb4ab5dccf542493185e4f5a7227638fc7f2a7125ba9b91825e4677f32'],
] as const;
const links = JSON.parse(linksText) as { start: string; drawn: string };
const rows = JSON.parse(rowsText) as { data: unknown }[];

const open = (text: string) => {
  const reading = readFile(text);
  if (!reading.ok) throw new Error(reading.problem);
  return reading.value;
};

describe('a world of version 1.0.0', () => {
  it('is tested with examples that never change', async () => {
    for (const [text, hash] of EXAMPLES) {
      const code = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      const hex = Array.from(new Uint8Array(code), (byte) => byte.toString(16).padStart(2, '0'));
      expect(hex.join('')).toBe(hash);
    }
  });

  it('is opened from a file with all that was in it, in the middle of a fire', () => {
    const { name, names, world, chronicle, history, start } = open(file);
    expect(name).toBe('Bizim göl');
    expect([...names.values()]).toEqual(['Şeker 🐰']);
    expect(world).toMatchObject({
      seed: 3083997897,
      size: 'medium',
      tick: 873,
      weather: 'drought',
      blaze: { at: 1300, burnt: 1057 },
      settings: { growth: 200, breeding: 100, arrivals: 1, disasters: 0 },
      disaster: null,
      quietUntil: 0,
    });
    const v1 = JSON.parse(file) as SaveData;
    // They live twice as long now, and are just as old for their kind.
    expect(world.animals).toMatchObject(
      v1.world.animals.map((animal) => ({ ...animal, age: animal.age * 2 })),
    );
    // What version 1 did not know: no snow and no ice yet, and a wind.
    expect(world).toMatchObject({ snow: 0, ice: new Uint8Array(world.terrain.length) });
    for (const layer of [world.dug, world.flood, world.cracks]) {
      expect(layer).toEqual(new Uint8Array(world.terrain.length));
    }
    // Trees are fully grown, and nothing else has changed.
    const [before, grown] = [decodeBytes(v1.world.plants), Terrain.tree];
    world.plants.forEach((amount, at) => {
      if (world.terrain[at] === grown) expect(amount).toBeGreaterThanOrEqual(SEEDLING);
      else expect(amount).toBe(before?.[at]);
    });
    expect(world.moisture).toBeGreaterThan(0);
    expect([world.windDirection, world.windStrength].every(Number.isInteger)).toBe(true);
    expect(chronicle.entries).toEqual(v1.chronicle.entries);
    expect(history.counts).toMatchObject(v1.history.counts);
    expect(start.animals).toMatchObject({ rabbit: 90, deer: 24, fox: 8, wolf: 6 });
    expect(start.terrain).toEqual(readyWorld('lakeside', 0).terrain);
  });

  it('gives animals the same families each time, and only possible ones', () => {
    const texts = [file, ...rows.map(({ data }) => JSON.stringify(data))];
    let families = 0;
    for (const text of texts) {
      const [{ world }, again] = [open(text), open(text)];
      expect(again.world.animals).toEqual(world.animals);
      const byId = new Map(world.animals.map((animal) => [animal.id, animal]));
      for (const { id, mother, generation, young } of world.animals) {
        const parent = byId.get(mother);
        expect(generation).toBe(mother === 0 ? 1 : (parent?.generation ?? 1) + 1);
        expect(young).toBe(world.animals.filter((animal) => animal.mother === id).length);
        if (parent) families++;
      }
      // Not all of them look the same.
      expect(new Set(world.animals.map(({ shade }) => shade)).size).toBeGreaterThan(3);
      expect(new Set(world.animals.map(({ pattern }) => pattern)).size).toBe(3);
    }
    expect(families).toBeGreaterThan(5);
  });

  it('gets the new species some time later, if animals may arrive', () => {
    const { world: snapshot, history } = open(file);
    const world = restoreWorld(snapshot);
    const newcomers = SPECIES.filter(
      (species) => !(V1.species as readonly string[]).includes(species),
    );
    expect(newcomers).toHaveLength(9);
    for (const species of newcomers) expect(countAnimals(world)[species], species).toBe(0);
    expect(history.counts.bear).toHaveLength(history.counts.rabbit.length);
    for (let i = 0; i < 1600; i++) stepWorld(world);
    const counts = countAnimals(world);
    for (const species of newcomers) {
      expect(counts[species], species).toBeGreaterThan(1);
    }
  });

  it('goes on, and is a world of this version from then on', () => {
    for (const text of [file, ...rows.map(({ data }) => JSON.stringify(data))]) {
      const save = open(text);
      const world = restoreWorld(save.world);
      const before = countAnimals(world);
      for (let i = 0; i < 100; i++) stepWorld(world);
      expect(findFaults(world)).toEqual([]);
      expect(countAnimals(world).rabbit).toBeGreaterThan(before.rabbit / 4);
      const data = toSaveData(save);
      expect(data).toMatchObject({ version: 2, engine: 2 });
      expect(readSave(JSON.parse(JSON.stringify(data)))).toEqual({ ok: true, value: save });
    }
  });

  it('has no disasters until the user wants them', () => {
    const world = restoreWorld(open(file).world);
    // Nothing comes during a drought or a fire, and there is one of each in the file.
    Object.assign(world, { weather: 'clear', blaze: null });
    const count = (ticks: number) => {
      let found = 0;
      for (let i = 0; i < ticks; i++) {
        world.tick++;
        world.events = [];
        passDisaster(world, tickKey(world.seed, world.tick));
        found += world.events.filter(({ kind }) => kind === 'disaster').length;
      }
      return found;
    };
    expect(count(60_000)).toBe(0);
    const settings = { ...world.settings, disasters: 1 };
    applyAction(world, { kind: 'settings', settings });
    expect(count(60_000)).toBeGreaterThan(0);
  });

  it('starts from a link, which says that it is an old one', async () => {
    const start = await readLink(links.start);
    const { terrain, settings } = open(file).world;
    // Without the species that version 1 did not have.
    const { rabbit, deer, fox, wolf } = readyWorld('lakeside', 1).animals;
    const animals = { ...forSpecies(() => 0), rabbit, deer, fox, wolf };
    const setup = { ...readyWorld('lakeside', 3083997897), settings, animals };
    expect(start).toEqual({ ok: true, value: { setup, old: true } });
    const drawn = await readLink(links.drawn);
    if (!drawn?.ok) throw new Error('The link cannot be read');
    expect(drawn.value.old).toBe(true);
    expect(drawn.value.setup.terrain).toEqual(terrain);
    // Shared again, it is a link of this version.
    const again = await readLink(await writeLink(drawn.value.setup));
    expect(again).toEqual({ ok: true, value: { setup: drawn.value.setup, old: false } });
  });

  it('is rejected if it could not have been written by version 1.0.0', async () => {
    const broken = { ok: false, problem: 'broken' };
    const data = JSON.parse(file) as SaveData;
    const [animal] = data.world.animals;
    const world = (changes: object) => ({ world: { ...data.world, ...changes } });
    for (const change of [
      { engine: 2 },
      { extra: 1 },
      { names: [[1, 5]] },
      world({ size: 'wide' }),
      world({ season: 'winter' }),
      world({ tick: 1 }),
      world({ animals: [{ ...animal, food: -5 }, ...data.world.animals.slice(1)] }),
      world({ animals: [{ ...animal, activity: 'fly' }, ...data.world.animals.slice(1)] }),
    ]) {
      expect(readSave({ ...data, ...change }), JSON.stringify(change).slice(0, 60)).toEqual(broken);
    }
    expect(await readLink(links.start.replace('.medium.', '.wide.'))).toEqual(broken);
    // Each format belongs to one engine.
    expect(await readLink(links.start.replace('.1.medium.', '.2.medium.'))).toEqual(broken);
    const now = await writeLink(readyWorld('lakeside', 1));
    expect(now).toContain('.2.medium.');
    expect(await readLink(now.replace('.2.medium.', '.1.medium.'))).toEqual(broken);
    expect(await readLink(links.start.replace(/\d+$/, '6-1'))).toEqual(broken);
  });
});
