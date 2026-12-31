import { LANGUAGES, detectLanguage, type Language } from '../i18n/index.ts';
import { loadChoice, saveChoice } from './stored.ts';

const NAME = 'language';

/** The language that was chosen before, or that of the browser. */
export function loadLanguage(): Language {
  const saved = loadChoice(NAME);
  return LANGUAGES.find((language) => language === saved) ?? detectLanguage(navigator.languages);
}

export function saveLanguage(language: Language): void {
  saveChoice(NAME, language);
}
