/** So many characters fit into a name. */
export const MAX_ANIMAL_NAME = 20;
export const MAX_WORLD_NAME = 40;

/** Invisible characters, except for spaces and for the one that joins the parts of an emoji. */
const INVISIBLE = /(?![\u200D\s])\p{C}/gu;

/** A name on a single line, without anything that could hide or turn around other text. */
export function cleanName(text: string, max: number): string {
  const line = text
    .slice(0, max * 20)
    .replace(INVISIBLE, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .normalize('NFC');
  const name = Array.from(line).slice(0, max).join('').trim();
  return /[^\s\u200D]/u.test(name) ? name : '';
}
