import { useI18n } from '../i18n/useI18n.ts';

interface VolumeSliderProps {
  /** In percent. */
  volume: number;
  onVolume: (volume: number) => void;
  className: string;
}

export function VolumeSlider({ volume, onVolume, className }: VolumeSliderProps) {
  const { t } = useI18n();
  return (
    <input
      type="range"
      min={0}
      max={100}
      step={5}
      value={volume}
      aria-label={t('sound.volume')}
      aria-valuetext={t('settings.percent', { value: volume })}
      title={t('sound.volume')}
      onChange={(event) => {
        onVolume(event.target.valueAsNumber);
      }}
      className={`block h-8 accent-leaf ${className}`}
    />
  );
}
