import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import { Button, PANEL } from './controls.tsx';
import { Icon } from './icons.tsx';

/** Milliseconds that it says how a photo went. */
const TELL = 4000;

interface CinemaBarProps {
  /** Whether nobody has moved for a while. Then even these buttons go away. */
  idle: boolean;
  /** Says whether there is a photo now. */
  onPhoto: () => Promise<boolean>;
  onClose: () => void;
}

/** All that is left of the controls while one only watches. */
export function CinemaBar({ idle, onPhoto, onClose }: CinemaBarProps) {
  const { t } = useI18n();
  const [photo, setPhoto] = useState<'saved' | 'failed' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const takePhoto = async () => {
    const taken = await onPhoto();
    setPhoto(taken ? 'saved' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setPhoto(null);
    }, TELL);
  };
  return (
    <div
      role="group"
      aria-label={t('cinema.label')}
      // Whoever uses the keyboard always sees where they are.
      className={`absolute right-2 bottom-2 flex max-w-[calc(100vw-1rem)] items-center p-1 has-focus-visible:pointer-events-auto has-focus-visible:opacity-100 motion-safe:transition-opacity motion-safe:duration-500 ${idle && !photo ? 'pointer-events-none opacity-0' : ''} ${PANEL}`}
    >
      <p role="status" className="text-sm font-semibold not-empty:px-2">
        {photo && t(`photo.${photo}`)}
      </p>
      <Button
        aria-label={t('photo.take')}
        title={t('photo.take')}
        onClick={() => {
          void takePhoto();
        }}
      >
        <Icon shape="photo" />
      </Button>
      <Button onClick={onClose} title={t('cinema.keys')} className="gap-2 text-sm">
        <Icon shape="close" />
        {t('cinema.close')}
      </Button>
    </div>
  );
}
