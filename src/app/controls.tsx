import type { ComponentProps } from 'react';
import { SPEEDS } from '../live/protocol.ts';
import { useI18n } from '../i18n/useI18n.ts';
import { Icon } from './icons.tsx';

export type PlaySpeed = (typeof SPEEDS)[number];

export function Button({ className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={`flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 font-semibold text-leaf hover:bg-leaf/10 aria-pressed:bg-leaf aria-pressed:text-white ${className}`}
      {...props}
    />
  );
}

export const DIALOG =
  'm-auto max-h-[90dvh] w-[min(34rem,calc(100vw-1.5rem))] overflow-auto rounded-xl border border-line bg-paper p-5 text-ink backdrop:bg-black/40';

export const PANEL = 'rounded-xl border border-line bg-paper shadow-md';

interface ToolbarProps {
  paused: boolean;
  /** `null` if there is only one. Then a pause is only one of the picture. */
  speed: PlaySpeed | null;
  onPause: () => void;
  onSpeed: (speed: PlaySpeed) => void;
  onZoom: (direction: 1 | -1) => void;
  onNeighbor: (direction: 1 | -1) => void;
}

export function Toolbar({ paused, speed, onPause, onSpeed, onZoom, onNeighbor }: ToolbarProps) {
  const { t } = useI18n();
  const divider = <span className="mx-0.5 w-px self-stretch bg-line" />;
  const icon = (
    shape: ComponentProps<typeof Icon>['shape'],
    label: string,
    onClick: () => void,
    className = '',
  ) => (
    <Button aria-label={label} title={label} onClick={onClick} className={className}>
      <Icon shape={shape} />
    </Button>
  );
  return (
    <div
      role="group"
      aria-label={t('controls.label')}
      className={`pointer-events-auto flex max-w-full items-center p-1 ${PANEL}`}
    >
      {icon(
        paused ? 'play' : 'pause',
        t(
          speed
            ? paused
              ? 'controls.play'
              : 'controls.pause'
            : paused
              ? 'controls.unfreeze'
              : 'controls.freeze',
        ),
        onPause,
      )}
      {speed && (
        <div role="group" aria-label={t('controls.speed')} className="flex">
          {SPEEDS.map((option) => (
            <Button
              key={option}
              aria-pressed={option === speed}
              onClick={() => {
                onSpeed(option);
              }}
              className="max-[400px]:min-w-9 max-[400px]:px-0"
            >
              {option}×
            </Button>
          ))}
        </div>
      )}
      {divider}
      {icon(
        'minus',
        t('controls.zoomOut'),
        () => {
          onZoom(-1);
        },
        'max-[400px]:min-w-9',
      )}
      {icon(
        'plus',
        t('controls.zoomIn'),
        () => {
          onZoom(1);
        },
        'max-[400px]:min-w-9',
      )}
      {divider}
      {icon(
        'previous',
        t('controls.previous'),
        () => {
          onNeighbor(-1);
        },
        'max-[400px]:min-w-9',
      )}
      {icon(
        'next',
        t('controls.next'),
        () => {
          onNeighbor(1);
        },
        'max-[400px]:min-w-9',
      )}
    </div>
  );
}
