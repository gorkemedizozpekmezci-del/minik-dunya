import { useState, type ReactNode } from 'react';
import type { MessageKey } from '../i18n/index.ts';
import { useI18n } from '../i18n/useI18n.ts';
import {
  BRUSH_SIZES,
  SPECIES,
  type BrushSize,
  type DisasterKind,
  type GroundBrush,
  type Weather,
} from '../sim/index.ts';
import type { Patience } from '../online/patience.ts';
import type { PlacedDisaster, ToolKind } from '../view/stage.ts';
import { Button, PANEL } from './controls.tsx';
import { AnimalIcon, GroundIcon } from './Drawing.tsx';
import { Icon } from './icons.tsx';
import { waitText } from './texts.ts';

const SIZE_NAMES = {
  0: 'tools.small',
  1: 'tools.medium',
  3: 'tools.large',
} as const satisfies Record<BrushSize, MessageKey>;

/** So many brushes do not fit onto a phone at once. */
const GROUPS = {
  ground: 'tools.ground',
  plants: 'tools.plants',
  animals: 'tools.animals',
  nature: 'tools.nature',
} as const satisfies Record<string, MessageKey>;
type GroupName = keyof typeof GROUPS;
const GROUP_NAMES = Object.keys(GROUPS) as GroupName[];
const GROUND = ['meadow', 'water', 'sand', 'rock'] as const satisfies readonly GroundBrush[];
const PLANTS = ['tree', 'bush'] as const satisfies readonly GroundBrush[];

const isPlaced = (tool: ToolKind) => tool === 'tornado' || tool === 'quake';

interface ToolTrayProps {
  brush: ToolKind | null;
  size: BrushSize;
  weather: Weather;
  /** The one of now. */
  disaster: DisasterKind | null;
  canUndo: boolean;
  /** How long all have to wait, in a shared world. */
  patience: Patience;
  /** With `null`, the brush is put away. */
  onBrush: (brush: ToolKind | null) => void;
  onSize: (size: BrushSize) => void;
  onWeather: (weather: Weather) => void;
  onDisaster: (kind: Exclude<DisasterKind, PlacedDisaster>) => void;
  onCalm: () => void;
  onUndo: () => void;
}

export function ToolTray(props: ToolTrayProps) {
  const { brush, size, weather, disaster, canUndo, patience, onBrush, onSize, onUndo } = props;
  const { onWeather, onDisaster, onCalm } = props;
  const { t } = useI18n();
  const [group, setGroup] = useState<GroupName>('animals');
  const tool = (option: ToolKind, icon: ReactNode) => (
    <Tool
      key={option}
      label={t(`brush.${option}`)}
      active={option === brush}
      wait={option === 'fire' || isPlaced(option) ? patience.disaster : 0}
      onClick={() => {
        onBrush(option === brush ? null : option);
      }}
    >
      {icon}
    </Tool>
  );
  const sky = (option: 'rain' | 'drought' | 'snow') => (
    <Tool
      label={t(`weather.${option}`)}
      active={option === weather && disaster !== 'blizzard'}
      wait={Math.max(patience.weather, option === 'drought' ? patience.disaster : 0)}
      onClick={() => {
        onWeather(option === weather && disaster !== 'blizzard' ? 'clear' : option);
      }}
    >
      <Icon shape={option} />
    </Tool>
  );
  const anywhere = (option: 'storm' | 'blizzard' | 'flood') => (
    <Tool
      label={t(`disaster.${option}`)}
      active={option === disaster}
      wait={option === disaster ? patience.calm : patience.disaster}
      onClick={() => {
        if (option === disaster) onCalm();
        else onDisaster(option);
      }}
    >
      <Icon shape={option} />
    </Tool>
  );
  const ground = (option: GroundBrush) => tool(option, <GroundIcon ground={option} />);
  const brushes: Record<GroupName, ReactNode> = {
    ground: GROUND.map(ground),
    plants: PLANTS.map(ground),
    animals: (
      <>
        {SPECIES.map((option) => tool(option, <AnimalIcon species={option} />))}
        {tool('remove', <Icon shape="remove" />)}
      </>
    ),
    nature: (
      <>
        <Group label={t('tools.weather')}>
          {sky('rain')}
          {sky('snow')}
          {sky('drought')}
        </Group>
        <Group label={t('tools.disasters')}>
          {tool('fire', <Icon shape="fire" />)}
          {anywhere('storm')}
          {anywhere('blizzard')}
          {anywhere('flood')}
          {tool('tornado', <Icon shape="tornado" />)}
          {tool('quake', <Icon shape="quake" />)}
        </Group>
      </>
    ),
  };
  const { weather: sooner, disaster: later } = patience;
  const waits = [
    sooner > 0 && t('wait.weather', { time: waitText(t, sooner) }),
    later > 0 && t('wait.disaster', { time: waitText(t, later) }),
  ].filter(Boolean);
  return (
    <section
      aria-label={t('tools.label')}
      className={`pointer-events-auto max-w-full p-1 ${PANEL}`}
    >
      <p className="px-2 pt-0.5 text-center text-sm">
        {brush
          ? t(isPlaced(brush) ? 'tools.place' : 'tools.active', {
              brush: t(`brush.${brush}`),
            })
          : t('tools.hint')}
      </p>
      {group === 'nature' && waits.length > 0 && (
        <p id="tools-wait" className="px-2 text-center text-sm font-semibold">
          {waits.join(' ')}
        </p>
      )}
      <div role="group" aria-label={t('tools.groups')} className="flex justify-center">
        {GROUP_NAMES.map((name) => (
          <Button
            key={name}
            aria-pressed={name === group}
            onClick={() => {
              setGroup(name);
            }}
            className="px-2 text-sm sm:px-3"
          >
            {t(GROUPS[name])}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-x-2">
        <Group label={t(GROUPS[group])}>{brushes[group]}</Group>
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
    <div role="group" aria-label={label} className="flex flex-wrap justify-center">
      {children}
    </div>
  );
}

interface ToolProps {
  label: string;
  active: boolean;
  /** It can still be pressed, and then tells why nothing happens. */
  wait?: number;
  onClick: () => void;
  children: ReactNode;
}

function Tool({ label, active, wait = 0, onClick, children }: ToolProps) {
  return (
    <Button
      aria-label={label}
      title={label}
      aria-pressed={active}
      aria-describedby={wait > 0 ? 'tools-wait' : undefined}
      onClick={onClick}
      className={`${wait > 0 ? 'opacity-50' : ''} max-[400px]:min-w-10 max-[400px]:px-1`}
    >
      {children}
    </Button>
  );
}
