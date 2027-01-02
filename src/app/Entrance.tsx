import { useI18n } from '../i18n/useI18n.ts';
import type { Species } from '../sim/index.ts';
import { PANEL } from './controls.tsx';
import { AnimalIcon } from './Drawing.tsx';
import { EntranceForm } from './EntranceForm.tsx';
import { LanguageSelect } from './LanguageSelect.tsx';
import type { Language } from '../i18n/index.ts';

const GREETING: readonly Species[] = ['duck', 'rabbit', 'squirrel', 'fox', 'frog'];

/** The first thing that someone sees, before there is any world. */
export function Entrance({ onLanguage }: { onLanguage: (language: Language) => void }) {
  const { t } = useI18n();
  return (
    <main className="fixed inset-0 flex overflow-auto bg-[#84a852] p-3">
      <div className={`m-auto w-full max-w-xl p-5 ${PANEL}`}>
        <div className="flex items-start justify-between gap-3">
          <h1 className="font-serif text-3xl font-semibold">{t('app.name')}</h1>
          <LanguageSelect onLanguage={onLanguage} className="border border-field" />
        </div>
        <p>{t('app.tagline')}</p>
        <div className="mt-1 mb-4 flex h-9 items-end gap-5 [&>canvas]:[zoom:2]">
          {GREETING.map((species) => (
            <AnimalIcon key={species} species={species} />
          ))}
        </div>
        <EntranceForm />
      </div>
    </main>
  );
}
