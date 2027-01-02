import type { I18n, MessageKey } from '../i18n/index.ts';
import type { Note } from '../live/chronicle.ts';
import type { AnimalView, Wind } from '../live/frame.ts';
import {
  TICKS_PER_DAY,
  TICKS_PER_YEAR,
  TRAITS,
  Terrain,
  seasonAt,
  type Species,
  type Brush,
} from '../sim/index.ts';
import type { No } from '../online/protocol.ts';
import type { VisitorNote } from '../together/notes.ts';
import type { Ending, StageState } from '../view/stage.ts';
import type { NameOf } from './names.ts';

/** These name the other animal, if it is still there. */
const FLEE = {
  fox: 'activity.flee.fox',
  wolf: 'activity.flee.wolf',
  bear: 'activity.flee.bear',
  hawk: 'activity.flee.hawk',
  owl: 'activity.flee.owl',
  duck: 'activity.flee.duck',
} as const satisfies Partial<Record<Species, MessageKey>>;
const HUNT = {
  rabbit: 'activity.hunt.rabbit',
  squirrel: 'activity.hunt.squirrel',
  deer: 'activity.hunt.deer',
  boar: 'activity.hunt.boar',
  songbird: 'activity.hunt.songbird',
  fish: 'activity.hunt.fish',
  duck: 'activity.hunt.duck',
  frog: 'activity.hunt.frog',
} as const satisfies Partial<Record<Species, MessageKey>>;
const CAUGHT = {
  fox: 'ending.caught.fox',
  wolf: 'ending.caught.wolf',
  bear: 'ending.caught.bear',
  hawk: 'ending.caught.hawk',
  owl: 'ending.caught.owl',
  duck: 'ending.caught.duck',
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
  const { lives, flock } = TRAITS[species];
  if (activity === 'wander' && (lives === 'air' || lives === 'water')) {
    return t(`activity.wander.${lives}`);
  }
  if (flock && (activity === 'court' || activity === 'follow')) {
    return t(`activity.${activity}.flock`);
  }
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

/** The season and the year of a tick. */
export function whenText(t: I18n['t'], tick: number): string {
  const year = Math.floor(tick / TICKS_PER_YEAR) + 1;
  return t('log.when', { season: t(`season.${seasonAt(tick)}`), year });
}

/** An age in ticks as years and days. */
export function ageText({ t, count }: I18n, ticks: number): string {
  if (ticks < TICKS_PER_DAY) return t('card.age.short');
  const years = Math.floor(ticks / TICKS_PER_YEAR);
  const days = Math.floor((ticks % TICKS_PER_YEAR) / TICKS_PER_DAY);
  const parts = [years > 0 && count(years, 'year'), days > 0 && count(days, 'day')];
  return t('card.age', { age: parts.filter(Boolean).join(' ') });
}

/** Only what is special about how an animal looks. */
const SHADES: readonly (MessageKey | null)[] = [
  'card.shade.0',
  'card.shade.1',
  null,
  'card.shade.3',
  'card.shade.4',
];
const PATTERNS: readonly (MessageKey | null)[] = [null, 'card.pattern.1', 'card.pattern.2'];
const BUILDS: readonly (MessageKey | null)[] = ['card.build.0', null, 'card.build.2'];

/** The family of an animal, and what it has from its parents. */
export function familyText(t: I18n['t'], animal: AnimalView): string {
  const { species, generation, young, adult, shade, pattern, build } = animal;
  const children = TRAITS[species].flock
    ? (['card.children.flock', 'card.childless.flock'] as const)
    : (['card.children', 'card.childless'] as const);
  const looks = [SHADES[shade], PATTERNS[pattern], adult ? BUILDS[build] : null];
  const parts = [
    t('card.family', { generation }),
    ...(adult ? [young > 0 ? t(children[0], { count: young }) : t(children[1])] : []),
    ...looks.flatMap((key) => (key ? [t(key)] : [])),
  ];
  return parts.join(' · ');
}

/** Winds are named after where they come from: that of direction 0 blows to the east. */
const ORIGINS = [
  'wind.from.west',
  'wind.from.northwest',
  'wind.from.north',
  'wind.from.northeast',
  'wind.from.east',
  'wind.from.southeast',
  'wind.from.south',
  'wind.from.southwest',
] as const satisfies readonly MessageKey[];
const WINDS = [
  'wind.calm',
  'wind.light',
  'wind.strong',
  'wind.storm',
] as const satisfies readonly MessageKey[];

export function windText(t: I18n['t'], { direction, strength }: Wind): string {
  return t(WINDS[strength] ?? 'wind.calm', { from: t(ORIGINS[direction] ?? 'wind.from.west') });
}

/** An entry of the log, in words. */
export function noteText(t: I18n['t'], nameOf: NameOf, note: Note): string {
  switch (note.kind) {
    case 'arrived':
      return t('log.arrived', { count: note.count, animals: t(`many.${note.species}`) });
    case 'gone':
      return t('log.gone', { animal: t(`one.${note.species}`) });
    case 'firstborn':
      return t(TRAITS[note.species].flock ? 'log.firstborn.flock' : 'log.firstborn', {
        animal: t(`one.${note.species}`),
        name: nameOf(note.mother),
      });
    case 'many':
      return t('log.many', { count: note.count, animals: t(`many.${note.species}`) });
    case 'young':
      return t('log.young', { name: nameOf(note.mother), count: note.count });
    case 'split':
      return t('log.split', { name: nameOf(note.mother) });
    case 'died':
      return endingText(t, nameOf, note, note.cause, null);
    case 'caught':
      return endingText(t, nameOf, note, 'caught', note.hunter);
    case 'weather':
      return t(`log.${note.weather}`);
    case 'season':
      return t(`log.${note.season}`);
    case 'fire':
      return t('log.fire');
    case 'fireEnded':
      return t('log.fireEnded', { count: note.count });
    case 'disaster':
      return t(`log.${note.disaster}`);
    case 'disasterEnded':
      return t(`log.${note.disaster}Ended`, { count: note.count });
  }
}

const isSpecies = (brush: Brush): brush is Species => brush in TRAITS;

const GROUNDS: Readonly<Record<number, MessageKey>> = {
  [Terrain.meadow]: 'brush.meadow',
  [Terrain.water]: 'brush.water',
  [Terrain.sand]: 'brush.sand',
  [Terrain.rock]: 'brush.rock',
  [Terrain.tree]: 'brush.tree',
  [Terrain.bush]: 'brush.bush',
  [Terrain.burnt]: 'ground.burnt',
  [Terrain.fallen]: 'ground.fallen',
};

/** What a visitor has done. Names are forgotten after a week, and then it was just someone. */
export function visitorText(t: I18n['t'], { name: known, doing }: VisitorNote): string {
  const name = known || t('visitors.someone');
  if (doing.kind === 'weather') return t(`visitors.${doing.weather}`, { name });
  if (doing.kind === 'disaster') return t(`visitors.${doing.disaster}`, { name });
  if (doing.kind === 'calm') return t('visitors.calm', { name });
  const { brush, count } = doing;
  if (brush === 'remove') {
    return t(count === 1 ? 'visitors.remove.one' : 'visitors.remove', { name, count });
  }
  if (!isSpecies(brush)) return t(`visitors.${brush}`, { name });
  return t('visitors.animals', {
    name,
    count,
    animal: t(count === 1 ? `one.${brush}` : `many.${brush}`),
  });
}

/** A short time to wait: longer ones do not have to be exact. */
export function waitText(t: I18n['t'], seconds: number): string {
  return seconds >= 90
    ? t('wait.minutes', { count: Math.ceil(seconds / 60) })
    : t('wait.seconds', { count: seconds });
}

/** Why something did not happen, and how long to wait if that helps. */
export function refusalText(t: I18n['t'], { reason, wait }: { reason: No; wait: number }): string {
  const why = t(`refused.${reason}`);
  if (wait === 0) return why;
  const isLong = wait >= 90;
  return `${why} ${t(isLong ? 'refused.minutes' : 'refused.seconds', { count: isLong ? Math.ceil(wait / 60) : wait })}`;
}

/** Where the brush is, for those who cannot see it. */
export function cursorText(
  t: I18n['t'],
  { kind, frozen, flooded, column, row }: NonNullable<StageState['cursor']>,
): string {
  let ground = GROUNDS[kind] ?? 'brush.meadow';
  if (flooded) ground = 'ground.flood';
  else if (frozen) ground = 'ground.ice';
  return t('map.cursor', { ground: t(ground), column: column + 1, row: row + 1 });
}
