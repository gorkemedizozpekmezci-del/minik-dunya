import { useI18n } from '../i18n/useI18n.ts';
import { Button, PANEL } from './controls.tsx';
import { Icon } from './icons.tsx';
import { library, type Notice } from './library.ts';

interface NoticeBarProps {
  text: string;
  error: boolean;
  onClose: () => void;
  className?: string;
}

export function NoticeBar({ text, error, onClose, className = '' }: NoticeBarProps) {
  const { t } = useI18n();
  return (
    <div
      role={error ? 'alert' : 'status'}
      className={`pointer-events-auto flex w-fit max-w-full items-center gap-2 py-1 pr-1 pl-3 text-sm ${PANEL} ${className}`}
    >
      <p className="font-semibold">{text}</p>
      <Button aria-label={t('notice.close')} title={t('notice.close')} onClick={onClose}>
        <Icon shape="close" />
      </Button>
    </div>
  );
}

/** What the library has to tell about the own worlds. */
export function LibraryNotice({ notice, className }: { notice: Notice; className?: string }) {
  const { t } = useI18n();
  return (
    <NoticeBar
      text={t(notice.text)}
      error={notice.error}
      onClose={() => {
        library.tell(null);
      }}
      {...(className && { className })}
    />
  );
}
