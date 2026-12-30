import { useI18n } from '../i18n/useI18n.ts';
import { Button, PANEL } from './controls.tsx';
import { Icon } from './icons.tsx';
import { library, type Notice } from './library.ts';

export function NoticeBar({ notice, className = '' }: { notice: Notice; className?: string }) {
  const { t } = useI18n();
  return (
    <div
      role={notice.error ? 'alert' : 'status'}
      className={`pointer-events-auto flex w-fit max-w-full items-center gap-2 py-1 pr-1 pl-3 text-sm ${PANEL} ${className}`}
    >
      <p className="font-semibold">{t(notice.text)}</p>
      <Button
        aria-label={t('notice.close')}
        title={t('notice.close')}
        onClick={() => {
          library.tell(null);
        }}
      >
        <Icon shape="close" />
      </Button>
    </div>
  );
}
