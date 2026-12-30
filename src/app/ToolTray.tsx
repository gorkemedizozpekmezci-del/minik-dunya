import type { ReactNode } from 'react';
import type { MessageKey } from '../i18n/index.ts';
import { useI18n } from '../i18n/useI18n.ts';
import {
  BRUSH_SIZES,
  GROUND_BRUSHES,
  SPECIES,
  type Brush,
  type BrushSize,
  type Weather,
} from '../sim/index.ts';
import { Button, PANEL } from './controls.tsx';
import { AnimalIcon, GroundIcon } from './Drawing.tsx';
import { Icon } from './icons.tsx';

const SIZE_NAMES = {
  0: 'tools.small',
  1: 'tools.medium',
  3: 'tools.large',
} as const satisfies Record<BrushSize, MessageKey>;

interface ToolTrayProps {
  brush: Brush | null;
  size: BrushSize;
  weather: Weather;
  canUndo: boolean;
  /** With `null`, the brush is put away. */
  onBrush: (brush: Brush | null) => void;
  onSize: (size: BrushSize) => void;
  onWeather: (weather: Weather) => void;
  onUndo: () => void;
}

export function ToolTray(props: ToolTrayProps) {
  const { brush, size, weather, canUndo, onBrush, onSize, onWeather, onUndo } = props;
  const { t } = useI18n();
  const tool = (option: Brush, icon: ReactNode) => (
    <Tool
      key={option}
      label={t(`brush.${option}`)}
      active={option === brush}
      onClick={() => {
        onBrush(option === brush ? null : option);
      }}
    >
      {icon}
    </Tool>
  );
  const sky = (option: 'rain' | 'drought') => (
    <Tool
      label={t(`weather.${option}`)}
      active={option === weather}
      onClick={() => {
        onWeather(option === weather ? 'clear' : option);
      }}
    >
      <Icon shape={option} />
    </Tool>
  );
  return (
    <section
      aria-label={t('tools.label')}
      className={`pointer-events-auto max-w-full p-1 ${PANEL}`}
    >
      <p className="px-2 pt-0.5 text-center text-sm">
        {brush ? t('tools.active', { brush: t(`brush.${brush}`) }) : t('tools.hint')}
      </p>
      <div className="flex flex-wrap justify-center gap-x-2">
        <Group label={t('tools.ground')}>
          {GROUND_BRUSHES.map((option) => tool(option, <GroundIcon ground={option} />))}
        </Group>
        <Group label={t('tools.animals')}>
          {SPECIES.map((option) => tool(option, <AnimalIcon species={option} />))}
          {tool('remove', <Icon shape="remove" />)}
        </Group>
        <Group label={t('tools.nature')}>
          {tool('fire', <Icon shape="fire" />)}
          {sky('rain')}
          {sky('drought')}
        </Group>
        <Group label={t('tools.size')}>
          {BRUSH_SIZES.map((option) => (
            <Tool
              key={option}
              label={t(SIZE_NAMES[option])}
              active={option === size}
              onClick={() => {
                onSize(option);
              }}
            >
              <span
                className="rounded-full bg-current"
                style={{ width: 6 + option * 4, height: 6 + option * 4 }}
              />
            </Tool>
          ))}
        </Group>
        <Button
          aria-label={t('tools.undo')}
          title={t('tools.undo')}
          // It stays in the order of the keyboard, so that the focus does not get lost.
          aria-disabled={!canUndo}
          onClick={() => {
            if (canUndo) onUndo();
          }}
          className="aria-disabled:opacity-40"
        >
          <Icon shape="undo" />
        </Button>
      </div>
    </section>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex">
      {children}
    </div>
  );
}

interface ToolProps {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}

function Tool({ label, active, onClick, children }: ToolProps) {
  return (
    <Button
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className="max-[400px]:min-w-10 max-[400px]:px-1"
    >
      {children}
    </Button>
  );
}
