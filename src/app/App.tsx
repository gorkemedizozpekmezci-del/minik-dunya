import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { createI18n, type Language } from '../i18n/index.ts';
import { I18nContext } from '../i18n/useI18n.ts';
import { Entrance } from './Entrance.tsx';
import { loadLanguage, saveLanguage } from './language.ts';
import { place } from './place.ts';
import { WorldView } from './WorldView.tsx';

export function App() {
  const [language, setLanguage] = useState<Language>(loadLanguage);
  const i18n = createI18n(language);
  const { t } = i18n;
  const title = `${t('app.name')} – ${t('app.tagline')}`;
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = title;
    saveLanguage(language);
  }, [language, title]);

  const mode = useStore(place, (place) => place.mode);
  return (
    <I18nContext value={i18n}>
      {mode ? (
        // Nothing of one world should be left in the other one.
        <WorldView key={mode} isShared={mode === 'shared'} onLanguage={setLanguage} />
      ) : (
        <Entrance onLanguage={setLanguage} />
      )}
    </I18nContext>
  );
}
