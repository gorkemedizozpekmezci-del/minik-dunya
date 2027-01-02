import { useI18n } from '../i18n/useI18n.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Connection } from '../online/protocol.ts';
import { Button, PANEL } from './controls.tsx';
import { enterOwn } from './place.ts';

/** The allowance of a day begins again at midnight in Greenwich. */
function nextDay(language: string): string {
  const next = (Math.floor(Date.now() / 86_400_000) + 1) * 86_400_000;
  return new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(next);
}

interface VisitBarProps {
  connection: Connection;
  isPaused: boolean;
  onRetry: () => void;
  onName: () => void;
}

/** How it stands with the shared world, whenever there is something to tell or to do. */
export function VisitBar({ connection, isPaused, onRetry, onName }: VisitBarProps) {
  const { t, language } = useI18n();
  const { phase } = connection;
  const reason = phase === 'over' ? connection.reason : null;
  if (phase === 'here' && !isPaused) return null;
  const text: MessageKey =
    phase === 'over'
      ? `visit.over.${connection.reason}`
      : phase === 'here'
        ? 'visit.paused'
        : `visit.${phase}`;
  const needsName = reason === 'name' || reason === 'rude';
  const needsPage = reason === 'outdated';
  return (
    <section
      aria-label={t('visit.label')}
      className={`pointer-events-auto mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-x-2 py-1 pr-1 pl-3 text-sm ${PANEL}`}
    >
      <p role={phase === 'over' ? 'alert' : 'status'} className="py-1 font-semibold">
        {t(text, { time: nextDay(language) })}
      </p>
      {(phase === 'lost' || phase === 'over') && (
        <div className="flex flex-wrap">
          <Button
            onClick={() => {
              if (needsName) onName();
              else if (needsPage) window.location.reload();
              else onRetry();
            }}
            className="px-3 text-sm"
          >
            {t(needsName ? 'visit.rename' : needsPage ? 'visit.reload' : 'visit.retry')}
          </Button>
          <Button onClick={() => void enterOwn()} className="px-3 text-sm">
            {t('place.own')}
          </Button>
        </div>
      )}
    </section>
  );
}
