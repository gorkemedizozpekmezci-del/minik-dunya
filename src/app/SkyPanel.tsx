import type { ReactNode } from 'react';
import type { MessageKey } from '../i18n/index.ts';
import { useI18n } from '../i18n/useI18n.ts';
import type { Wind } from '../live/frame.ts';
import type { Season, Weather } from '../sim/index.ts';
import { Icon } from './icons.tsx';
import { windText } from './texts.ts';

interface SkyPanelProps {
  season: Season;
  night: boolean;
  weather: Weather;
  wind: Wind;
}

/** The season, day or night, the weather and the wind, in a single line. */
export function SkyPanel({ season, night, weather, wind }: SkyPanelProps) {
  const { t } = useI18n();
  return (
    <dl
      aria-label={t('sky.label')}
      className="flex h-6 items-center max-[350px]:h-auto max-[350px]:flex-wrap gap-1 text-sm sm:gap-1.5"
    >
      <Fact name="sky.season" text={t(`season.${season}`)} shown />
      <Fact name="sky.time" text={t(night ? 'sky.night' : 'sky.day')}>
        <Icon shape={night ? 'night' : 'day'} />
      </Fact>
      {weather !== 'clear' && (
        <Fact name="sky.weather" text={t(`weather.${weather}`)}>
          <Icon shape={weather} />
        </Fact>
      )}
      <Fact name="sky.wind" text={windText(t, wind)}>
        <WindArrow {...wind} />
      </Fact>
    </dl>
  );
}

interface FactProps {
  name: MessageKey;
  text: string;
  /** Whether the text can be seen. Otherwise there is an icon for it. */
  shown?: boolean;
  children?: ReactNode;
}

function Fact({ name, text, shown = false, children }: FactProps) {
  const { t } = useI18n();
  return (
    <div title={text} className="flex items-center text-leaf">
      <dt className="sr-only">{t(name)}</dt>
      <dd className={shown ? 'font-semibold' : 'flex'}>
        {children}
        <span className={shown ? '' : 'sr-only'}>{text}</span>
      </dd>
    </div>
  );
}

/** Points to where the wind blows, with a chevron for each of its strengths. A ring means calm. */
function WindArrow({ direction, strength }: Wind) {
  const chevrons = Array.from({ length: strength }, (_, index) => 12 + (index - strength / 2) * 6);
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5 fill-none stroke-current stroke-3 [stroke-linecap:round] [stroke-linejoin:round]"
    >
      {strength === 0 ? (
        <circle cx="12" cy="12" r="5" />
      ) : (
        <g transform={`rotate(${String(direction * 45)} 12 12)`}>
          {chevrons.map((x) => (
            <path key={x} d={`M${String(x)} 6l6 6-6 6`} />
          ))}
        </g>
      )}
    </svg>
  );
}
