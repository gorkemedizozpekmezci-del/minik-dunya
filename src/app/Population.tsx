import { useI18n } from '../i18n/useI18n.ts';
import type { Species } from '../sim/index.ts';
import { PANEL } from './controls.tsx';
import { AnimalIcon } from './Drawing.tsx';
import { LIVING, LIVINGS } from './groups.ts';

/** How many of each species there are now. On a phone, these are two rows: the land, and the rest. */
export function Population({ counts }: { counts: Record<Species, number> }) {
  const { t } = useI18n();
  return (
    <dl
      aria-label={t('counts.label')}
      className={`pointer-events-auto grid w-fit max-w-full grid-cols-[repeat(7,auto)] max-[350px]:grid-cols-[repeat(6,auto)] gap-x-[3px] px-1 py-1 max-sm:text-xs sm:flex sm:flex-wrap sm:gap-x-3 sm:px-2 sm:text-sm ${PANEL}`}
    >
      {LIVINGS.flatMap((group, index) =>
        LIVING[group].map((species, place) => (
          <div
            key={species}
            title={t(`species.${species}`)}
            className={`flex h-6 items-center gap-0.5 sm:gap-1.5 ${index > 0 && place === 0 ? 'sm:border-l sm:border-line sm:pl-3' : ''}`}
          >
            <dt className="flex w-[22px] shrink-0 justify-center sm:w-6">
              <AnimalIcon species={species} />
              <span className="sr-only">{t(`species.${species}`)}</span>
            </dt>
            <dd className="min-w-5 font-semibold tabular-nums">{counts[species]}</dd>
          </div>
        )),
      )}
    </dl>
  );
}
