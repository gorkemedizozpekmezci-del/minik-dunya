import { useLayoutEffect, useRef, type PointerEvent } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import type { Stage } from '../view/stage.ts';
import { PANEL } from './controls.tsx';

/** The whole map from high above. The keyboard moves the large map itself, so it needs no keys here. */
export function Minimap({ stage, className }: { stage: Stage | null; className: string }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  // Before the browser shows it. An empty canvas would be black for a moment.
  useLayoutEffect(() => {
    if (!stage || !canvas.current || !frame.current) return;
    stage.setOverview({ canvas: canvas.current, frame: frame.current });
    return () => {
      stage.setOverview(null);
    };
  }, [stage]);

  const go = (event: PointerEvent<HTMLElement>) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    stage?.goTo((event.clientX - left) / width, (event.clientY - top) / height);
  };
  return (
    <div className={`p-1 ${PANEL} ${className}`}>
      <div
        role="img"
        aria-label={t('minimap.label')}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          go(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) go(event);
        }}
        className="relative aspect-[8/5] w-full cursor-pointer touch-none overflow-hidden rounded-lg select-none"
      >
        <canvas ref={canvas} className="block size-full" />
        <div
          ref={frame}
          className="pointer-events-none absolute border-2 border-white outline-1 outline-ink"
        />
      </div>
    </div>
  );
}
