import { useI18n } from '../i18n/useI18n.ts';
import type { Entry } from '../live/chronicle.ts';
import { TICKS_PER_YEAR } from '../sim/index.ts';
import { Button, PANEL } from './controls.tsx';
import { Icon } from './icons.tsx';
import type { NameOf } from './names.ts';
import { noteText } from './texts.ts';

interface LogPanelProps {
  entries: readonly Entry[];
  nameOf: NameOf;
  onVisit: (at: number) => void;
  onClose: () => void;
}

export function LogPanel({ entries, nameOf, onVisit, onClose }: LogPanelProps) {
  const { t } = useI18n();
  return (
    <section
      aria-label={t('log.title')}
      className={`pointer-events-auto flex max-h-[38dvh] w-72 max-w-full flex-col p-1 sm:max-h-[60dvh] ${PANEL}`}
    >
      <div className="flex items-center justify-between pl-2">
        <h2 className="font-serif text-lg font-semibold">{t('log.title')}</h2>
        <Button aria-label={t('log.close')} title={t('log.close')} onClick={onClose}>
          <Icon shape="close" />
        </Button>
      </div>
      {entries.length === 0 ? (
        <p className="px-2 pb-2 text-sm">{t('log.empty')}</p>
      ) : (
        <ol tabIndex={0} aria-label={t('log.title')} className="overflow-y-auto text-sm">
          {entries.map(({ id, tick, at, note }) => {
            const content = (
              <>
                <span className="w-14 shrink-0">
                  {t('log.year', { year: Math.floor(tick / TICKS_PER_YEAR) + 1 })}
                </span>
                <span>{noteText(t, nameOf, note)}</span>
              </>
            );
            const layout = 'flex min-h-11 w-full items-center gap-2 px-2 py-1 text-left';
            return (
              <li key={id} className="border-t border-line">
                {at === null ? (
                  <p className={layout}>{content}</p>
                ) : (
                  <button
                    type="button"
                    title={t('log.show')}
                    onClick={() => {
                      onVisit(at);
                    }}
                    className={`${layout} rounded-lg font-semibold text-leaf hover:bg-leaf/10`}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
