import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import {
  DEFAULT_SETTINGS,
  SETTINGS,
  SETTING_NAMES,
  type SettingName,
  type Settings,
} from '../sim/index.ts';
import { Button, PANEL } from './controls.tsx';
import { Icon } from './icons.tsx';
import type { Sound } from './useSound.ts';
import { VolumeSlider } from './VolumeSlider.tsx';

interface SettingsPanelProps {
  /** `null` if they are not for this user to change. */
  settings: Settings | null;
  onChange: (settings: Settings) => void;
  sound: Sound;
  /** Whether it is never dark on the map. */
  alwaysDay: boolean;
  onAlwaysDay: (alwaysDay: boolean) => void;
  /** Whether the user wants the plain drawing, and whether there is a choice at all. */
  simple: boolean;
  capable: boolean;
  onSimple: (simple: boolean) => void;
  onClose: () => void;
}

const STEP = 10;
type PercentName = Exclude<SettingName, 'arrivals' | 'disasters'>;
const PERCENTS = SETTING_NAMES.filter(
  (name): name is PercentName => name !== 'arrivals' && name !== 'disasters',
);

export function SettingsPanel({
  settings,
  onChange,
  sound,
  alwaysDay,
  onAlwaysDay,
  simple,
  capable,
  onSimple,
  onClose,
}: SettingsPanelProps) {
  const { t } = useI18n();
  return (
    <section
      aria-label={t('settings.title')}
      className={`pointer-events-auto flex max-h-[60dvh] w-72 max-w-full flex-col p-1 ${PANEL}`}
    >
      <div className="flex items-center justify-between pl-2">
        <h2 className="font-serif text-lg font-semibold">{t('settings.title')}</h2>
        <Button aria-label={t('settings.close')} title={t('settings.close')} onClick={onClose}>
          <Icon shape="close" />
        </Button>
      </div>
      <div className="space-y-1 overflow-y-auto px-2 pb-2 text-sm">
        {settings && <NatureSettings settings={settings} onChange={onChange} />}
        <h3 className="border-line font-serif text-base font-semibold not-first:mt-4 not-first:border-t not-first:pt-3">
          {t('settings.view')}
        </h3>
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            checked={alwaysDay}
            aria-describedby="setting-day-hint"
            onChange={(event) => {
              onAlwaysDay(event.target.checked);
            }}
            className="size-5 shrink-0 accent-leaf"
          />
          {t('settings.day')}
        </label>
        <p id="setting-day-hint" className="-mt-1 mb-2">
          {t('settings.day.hint')}
        </p>
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            checked={simple || !capable}
            aria-disabled={!capable}
            aria-describedby="setting-simple-hint"
            onChange={(event) => {
              if (capable) onSimple(event.target.checked);
            }}
            className="size-5 shrink-0 accent-leaf aria-disabled:opacity-60"
          />
          {t('settings.simple')}
        </label>
        <p id="setting-simple-hint" className="-mt-1">
          {t(capable ? 'settings.simple.hint' : 'settings.simple.only')}
        </p>
        <h3 className="mt-4 border-t border-line pt-3 font-serif text-base font-semibold">
          {t('settings.sound')}
        </h3>
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            checked={sound.status === 'on'}
            aria-disabled={sound.status === 'broken'}
            aria-describedby="setting-sound-hint"
            onChange={sound.toggle}
            className="size-5 shrink-0 accent-leaf aria-disabled:opacity-60"
          />
          {t('sound.label')}
        </label>
        <div aria-hidden="true" className="flex justify-between gap-2 font-semibold">
          <span>{t('sound.volume')}</span>
          <span className="tabular-nums">{t('settings.percent', { value: sound.volume })}</span>
        </div>
        <VolumeSlider volume={sound.volume} onVolume={sound.setVolume} className="w-full" />
        <p id="setting-sound-hint">
          {t(sound.status === 'broken' ? 'sound.broken' : 'sound.hint')}
        </p>
      </div>
    </section>
  );
}

function NatureSettings({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (settings: Settings) => void;
}) {
  const { t } = useI18n();
  const isDefault = SETTING_NAMES.every((name) => settings[name] === DEFAULT_SETTINGS[name]);
  return (
    <>
      <h3 className="font-serif text-base font-semibold">{t('settings.nature')}</h3>
      {PERCENTS.map((name) => (
        <Slider
          key={name}
          name={name}
          value={settings[name]}
          onCommit={(value) => {
            onChange({ ...settings, [name]: value });
          }}
        />
      ))}
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input
          type="checkbox"
          checked={settings.arrivals === 1}
          onChange={(event) => {
            onChange({ ...settings, arrivals: event.target.checked ? 1 : 0 });
          }}
          className="size-5 shrink-0 accent-leaf"
        />
        {t('settings.arrivals')}
      </label>
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input
          type="checkbox"
          checked={settings.disasters === 1}
          aria-describedby="setting-disasters-hint"
          onChange={(event) => {
            onChange({ ...settings, disasters: event.target.checked ? 1 : 0 });
          }}
          className="size-5 shrink-0 accent-leaf"
        />
        {t('settings.disasters')}
      </label>
      <p id="setting-disasters-hint" className="-mt-1 mb-2">
        {t('settings.disasters.hint')}
      </p>
      <Button
        aria-disabled={isDefault}
        onClick={() => {
          if (!isDefault) onChange(DEFAULT_SETTINGS);
        }}
        className="w-full border border-field aria-disabled:opacity-60"
      >
        {t('settings.reset')}
      </Button>
    </>
  );
}

interface SliderProps {
  name: PercentName;
  value: number;
  /** When the slider is let go. Otherwise old animals could die just because it passed by. */
  onCommit: (value: number) => void;
}

function Slider({ name, value, onCommit }: SliderProps) {
  const { t } = useI18n();
  /** While it is moved. */
  const [moved, setMoved] = useState<number | null>(null);
  const shown = moved ?? value;
  const input = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });
  useEffect(() => {
    // React calls it a change with every move. The browser only does when it is let go.
    const slider = input.current;
    const change = () => {
      if (slider) commit.current(slider.valueAsNumber);
      setMoved(null);
    };
    slider?.addEventListener('change', change);
    return () => slider?.removeEventListener('change', change);
  }, []);
  const { min, max } = SETTINGS[name];
  return (
    <div>
      <div className="flex justify-between gap-2 font-semibold">
        <label htmlFor={`setting-${name}`}>{t(`settings.${name}`)}</label>
        <output htmlFor={`setting-${name}`} className="tabular-nums">
          {t('settings.percent', { value: shown })}
        </output>
      </div>
      <input
        ref={input}
        id={`setting-${name}`}
        type="range"
        min={min}
        max={max}
        step={STEP}
        value={shown}
        aria-valuetext={t('settings.percent', { value: shown })}
        aria-describedby={`setting-${name}-hint`}
        onChange={(event) => {
          setMoved(event.target.valueAsNumber);
        }}
        className="block h-8 w-full accent-leaf"
      />
      <p id={`setting-${name}-hint`} className="-mt-1 mb-2">
        {t(`settings.${name}.hint`)}
      </p>
    </div>
  );
}
