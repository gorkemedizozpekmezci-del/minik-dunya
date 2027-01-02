import { LANGUAGES, LANGUAGE_NAMES, type Language } from '../i18n/index.ts';
import { useI18n } from '../i18n/useI18n.ts';

interface LanguageSelectProps {
  onLanguage: (language: Language) => void;
  className?: string;
}

export function LanguageSelect({ onLanguage, className = '' }: LanguageSelectProps) {
  const { t, language } = useI18n();
  return (
    <select
      aria-label={t('app.language')}
      value={language}
      onChange={(event) => {
        onLanguage(event.target.value as Language);
      }}
      className={`min-h-11 rounded-lg bg-paper max-[350px]:w-16 sm:px-2 ${className}`}
    >
      {LANGUAGES.map((option) => (
        <option key={option} value={option}>
          {LANGUAGE_NAMES[option]}
        </option>
      ))}
    </select>
  );
}
