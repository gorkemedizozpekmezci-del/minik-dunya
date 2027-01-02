import { useI18n } from '../i18n/useI18n.ts';
import type { DisasterKind } from '../sim/index.ts';
import { Button, PANEL } from './controls.tsx';
import { Icon } from './icons.tsx';
import { waitText } from './texts.ts';

interface DisasterBarProps {
  kind: DisasterKind;
  /** Shows where it is, if it is only in one place. */
  onVisit: (() => void) | null;
  onCalm: () => void;
  /** In so many seconds it can be ended: in a shared world, all should see it first. */
  wait: number;
}

/** Tells which disaster there is now, and lets the user end it. */
export function DisasterBar({ kind, onVisit, onCalm, wait }: DisasterBarProps) {
  const { t } = useI18n();
  return (
    <section
      aria-label={t('disaster.label')}
      className={`pointer-events-auto mx-auto flex w-fit max-w-full items-center gap-1 py-1 pr-1 pl-3 text-sm ${PANEL}`}
    >
      <Icon shape={kind} />
      <p role="status" className="px-1 font-semibold">
        {t(`disaster.now.${kind}`)}
      </p>
      {onVisit && (
        <Button onClick={onVisit} className="px-3 text-sm">
          {t('disaster.show')}
        </Button>
      )}
      {wait > 0 ? (
        <p className="flex min-h-11 items-center px-2">
          {t('wait.calm', { time: waitText(t, wait) })}
        </p>
      ) : (
        <Button onClick={onCalm} title={t('disaster.calm.hint')} className="px-3 text-sm">
          {t('disaster.calm')}
        </Button>
      )}
    </section>
  );
}
