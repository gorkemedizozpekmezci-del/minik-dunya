import { LANGUAGES, detectLanguage, type Language } from '../i18n/index.ts';

const KEY = 'minik-dunya.language';

/** The language that was chosen before, or that of the browser. */
export function loadLanguage(): Language {
  try {
    const saved = localStorage.getItem(KEY);
    const known = LANGUAGES.find((language) => language === saved);
    if (known) return known;
  } catch {
    // The browser does not let the page keep anything.
  }
  return detectLanguage(navigator.languages);
}

export function saveLanguage(language: Language): void {
  try {
    localStorage.setItem(KEY, language);
  } catch {
    // Then it is chosen again next time.
  }
}
