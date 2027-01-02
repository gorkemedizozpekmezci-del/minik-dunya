import { en } from './en.ts';
import { tr } from './tr.ts';

export const LANGUAGES = ['tr', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export type MessageKey = keyof typeof tr;
/** Every language must define every key, so a missing translation fails the type check. */
export type Messages = Record<MessageKey, string>;
export type MessageParams = Record<string, string | number>;

export const catalogs: Record<Language, Messages> = { tr, en };

/** Each language under its own name, so that everyone can find theirs. */
export const LANGUAGE_NAMES: Record<Language, string> = { tr: 'Türkçe', en: 'English' };

export interface I18n {
  language: Language;
  /** Looks up a message and fills in its `{placeholders}`. Numbers get the form of the language. */
  t: (key: MessageKey, params?: MessageParams) => string;
  /** A number of days or years. */
  count: (value: number, unit: 'day' | 'year') => string;
  /** A day and a time. */
  date: (time: number) => string;
  /** How long ago something was, in milliseconds. */
  ago: (time: number) => string;
}

export function createI18n(language: Language): I18n {
  const numbers = new Intl.NumberFormat(language);
  const relative = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  const dates = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  return {
    language,
    count: (value, unit) =>
      new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'long' }).format(value),
    date: (time) => dates.format(time),
    ago: (time) => {
      // The clocks of two computers are never the same.
      const minutes = Math.max(0, Math.floor(time / 60_000));
      if (minutes < 1) return relative.format(0, 'second');
      if (minutes < 60) return relative.format(-minutes, 'minute');
      const hours = Math.floor(minutes / 60);
      return hours < 24
        ? relative.format(-hours, 'hour')
        : relative.format(-Math.floor(hours / 24), 'day');
    },
    t: (key, params = {}) =>
      catalogs[language][key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
        const value = params[name];
        return typeof value === 'number' ? numbers.format(value) : (value ?? placeholder);
      }),
  };
}

export function detectLanguage(preferred: readonly string[]): Language {
  return preferred[0]?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}
