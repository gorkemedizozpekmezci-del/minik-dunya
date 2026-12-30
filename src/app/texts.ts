import type { I18n, MessageKey } from '../i18n/index.ts';
import type { Note } from '../live/chronicle.ts';
import type { AnimalView } from '../live/frame.ts';
import { Terrain, type Species } from '../sim/index.ts';
import type { Ending } from '../view/stage.ts';
import type { NameOf } from './names.ts';

/** These name the other animal, if it is still there. */
const FLEE = {
  fox: 'activity.flee.fox',
  wolf: 'activity.flee.wolf',
} as const satisfies Partial<Record<Species, MessageKey>>;
const HUNT = {
  rabbit: 'activity.hunt.rabbit',
  deer: 'activity.hunt.deer',
} as const satisfies Partial<Record<Species, MessageKey>>;
const CAUGHT = {
  fox: 'ending.caught.fox',
  wolf: 'ending.caught.wolf',
} as const satisfies Partial<Record<Species, MessageKey>>;

const pick = (texts: Partial<Record<Species, MessageKey>>, other: Species | null) =>
  other === null ? undefined : texts[other];

/** What an animal is doing, in words. */
export function activityText(
  t: I18n['t'],
  { species, activity }: AnimalView,
  other: Species | null,
): string {
  if (activity === 'flee') return t(pick(FLEE, other) ?? 'activity.flee');
  if (activity === 'hunt') return t(pick(HUNT, other) ?? 'activity.hunt');
  if (activity === 'forage' && species !== 'rabbit') return t('activity.forage.any');
  return t(`activity.${activity}`);
}

/** How the life of an animal ended, in words. */
export function endingText(
  t: I18n['t'],
  nameOf: NameOf,
  { id }: Pick<AnimalView, 'id'>,
  ending: Ending,
  other: Species | null,
): string {
  const key = ending === 'caught' ? pick(CAUGHT, other) : undefined;
  return t(key ?? `ending.${ending}`, { name: nameOf(id) });
}

/** An entry of the log, in words. */
export function noteText(t: I18n['t'], nameOf: NameOf, note: Note): string {
  switch (note.kind) {
    case 'arrived':
      return t('log.arrived', { count: note.count, animals: t(`many.${note.species}`) });
    case 'gone':
      return t('log.gone', { animal: t(`one.${note.species}`) });
    case 'firstborn':
      return t('log.firstborn', { animal: t(`one.${note.species}`), name: nameOf(note.mother) });
    case 'many':
      return t('log.many', { count: note.count, animals: t(`many.${note.species}`) });
    case 'young':
      return t('log.young', { name: nameOf(note.mother), count: note.count });
    case 'died':
      return endingText(t, nameOf, note, note.cause, null);
    case 'caught':
      return endingText(t, nameOf, note, 'caught', note.hunter);
    case 'weather':
      return t(`log.${note.weather}`);
    case 'fire':
      return t('log.fire');
    case 'fireEnded':
      return t('log.fireEnded', { count: note.count });
  }
}

const GROUNDS: Readonly<Record<number, MessageKey>> = {
  [Terrain.meadow]: 'brush.meadow',
  [Terrain.water]: 'brush.water',
  [Terrain.sand]: 'brush.sand',
  [Terrain.rock]: 'brush.rock',
  [Terrain.tree]: 'brush.tree',
  [Terrain.bush]: 'brush.bush',
  [Terrain.burnt]: 'ground.burnt',
};

/** Where the brush is, for those who cannot see it. */
export function cursorText(
  t: I18n['t'],
  { kind, column, row }: { kind: number; column: number; row: number },
): string {
  const ground = t(GROUNDS[kind] ?? 'brush.meadow');
  return t('map.cursor', { ground, column: column + 1, row: row + 1 });
}
