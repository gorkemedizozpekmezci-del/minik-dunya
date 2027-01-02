import { cleanName } from '../share/text.ts';

export const MAX_PLAYER_NAME = 20;
/** Marks above or below the same letter. Some languages need two, but nobody needs a tower. */
const MAX_MARKS = 2;

/**
 * Words that nobody wants to read on a screen for children, in Turkish and English. It is a short list
 * on purpose: it stops what is said without thinking, and no list stops those who try hard.
 *
 * `anywhere` also counts inside of other words. All others could be a part of a good one, like
 * "klasik", so they only count as a word of their own.
 */
const RUDE = {
  anywhere: [
    'orospu',
    'yarrak',
    'amcik',
    'siktir',
    'sikeyim',
    'sikerim',
    'pezevenk',
    'kahpe',
    'gotveren',
    'fuck',
    'nigger',
    'nigga',
    'faggot',
    'bitch',
    'asshole',
    'whore',
    'hitler',
    'porn',
  ],
  alone: [
    'amk',
    'aq',
    'amq',
    'sik',
    'sikik',
    'ibne',
    'yavsak',
    'gavat',
    'kaltak',
    'surtuk',
    'amina',
    'shit',
    'cunt',
    'dick',
    'cock',
    'slut',
    'rape',
    'sex',
    'nazi',
  ],
  /** Without the Turkish letter, these are harmless words of other languages. */
  turkish: ['göt', 'piç'],
} as const;

const LOOKALIKES: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
  ı: 'i',
};

/** Only plain small letters, so that the same word always looks the same. */
const plain = (text: string): string =>
  Array.from(
    text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, ''),
    (letter) => LOOKALIKES[letter] ?? letter,
  ).join('');

/** The same word without letters that are held down. */
const forms = (word: string): string[] => [
  word,
  word.replace(/(\p{L})\1+/gu, '$1'),
  word.replace(/(\p{L})\1{2,}/gu, '$1$1'),
];

export function isRude(name: string): boolean {
  const split = (text: string) => text.split(/[^\p{L}]+/u).filter(Boolean);
  const words = split(plain(name));
  // "K ö t ü": whoever spells a word wants it to be read as one.
  const isSpelled = words.length > 2 && words.every((word) => word.length === 1);
  const all = (isSpelled ? [words.join('')] : words).flatMap(forms);
  const turkish: readonly string[] = RUDE.turkish;
  const alone: readonly string[] = RUDE.alone;
  return (
    all.some((word) => alone.includes(word) || RUDE.anywhere.some((rude) => word.includes(rude))) ||
    split(name.normalize('NFC').toLocaleLowerCase('tr')).some((word) => turkish.includes(word))
  );
}

export type Naming = { ok: true; name: string } | { ok: false; reason: 'name' | 'rude' };

/** A name that can be shown to others, or why it cannot. Nobody gets the name of someone who is there. */
export function playerName(text: string, taken: Iterable<string>): Naming {
  const marks = new RegExp(`(\\p{M}{${MAX_MARKS}})\\p{M}+`, 'gu');
  // In this form, each mark is a character of its own.
  const shorter = text.slice(0, 200).normalize('NFD').replace(marks, '$1');
  const name = cleanName(shorter, MAX_PLAYER_NAME);
  if (name === '') return { ok: false, reason: 'name' };
  if (isRude(name)) return { ok: false, reason: 'rude' };
  const others = new Set(Array.from(taken, plain));
  if (!others.has(plain(name))) return { ok: true, name };
  for (let number = 2; ; number++) {
    const end = ` ${number}`;
    const numbered = cleanName(name, MAX_PLAYER_NAME - end.length) + end;
    if (!others.has(plain(numbered))) return { ok: true, name: numbered };
  }
}
