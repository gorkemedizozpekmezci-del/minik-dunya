import { useState } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import type { HistoryState } from '../live/history.ts';
import { SPECIES, TRAITS, type Species } from '../sim/index.ts';
import { linePath, scaleFor, summarize, timeMarks } from './chart.ts';
import { Button, PANEL } from './controls.tsx';
import { AnimalIcon } from './Drawing.tsx';
import { LIVING, LIVINGS, type Living } from './groups.ts';
import { Icon } from './icons.tsx';
import { whenText } from './texts.ts';

interface ChartPanelProps {
  history: HistoryState;
  /** How many there are now. */
  counts: Record<Species, number>;
  onClose: () => void;
}

/**
 * How many animals there have been. Each species has its own scale, because a few wolves would be a
 * flat line next to hundreds of rabbits. The time is the same for all.
 */
export function ChartPanel({ history, counts, onClose }: ChartPanelProps) {
  const { t } = useI18n();
  /** The time that is looked at, in ticks, or `null` for now. */
  const [chosen, setChosen] = useState<number | null>(null);
  /** All thirteen at once would be too small, or too high. */
  const [group, setGroup] = useState<Living>('land');
  const shown = LIVING[group];
  const last = history.counts.rabbit.length - 1;
  const index =
    chosen === null ? last : Math.min(last, Math.max(0, Math.round(chosen / history.interval)));
  const past = index < last;
  const countOf = (species: Species) =>
    (past ? history.counts[species][index] : undefined) ?? counts[species];
  const choose = (next: number) => {
    setChosen(next >= last ? null : next * history.interval);
  };
  const time = past ? whenText(t, index * history.interval) : t('chart.now');
  const { unit, marks } = timeMarks(history);
  const place = last === 0 ? 100 : (index * 100) / last;
  return (
    <section
      aria-label={t('chart.title')}
      className={`pointer-events-auto max-h-[calc(100dvh-24.5rem)] sm:max-h-[min(55dvh,calc(100dvh-22rem))] w-[min(35rem,100%)] short:max-h-[calc(100dvh-13rem)] overflow-y-auto p-1 ${PANEL}`}
    >
      <div className="flex items-center gap-3 pl-2">
        <h2 className="font-serif text-lg font-semibold">{t('chart.title')}</h2>
        <p className="ml-auto text-sm font-semibold">{time}</p>
        <Button aria-label={t('chart.close')} title={t('chart.close')} onClick={onClose}>
          <Icon shape="close" />
        </Button>
      </div>
      <div role="group" aria-label={t('chart.groups')} className="mb-1 flex px-1">
        {LIVINGS.map((name) => (
          <Button
            key={name}
            aria-pressed={name === group}
            onClick={() => {
              setGroup(name);
            }}
            className="px-3 text-sm"
          >
            {t(`chart.${name}`)}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-[auto_1fr_auto] gap-x-2 gap-y-2 px-2 text-sm">
        {shown.map((species, row) => {
          const scale = scaleFor(history.counts[species]);
          const line = linePath(history.counts[species], scale);
          return (
            <div key={species} className="contents">
              <div
                className="col-start-1 flex h-8 sm:h-10 items-center gap-2"
                style={{ gridRow: row + 1 }}
              >
                <span className="flex w-5 justify-center">
                  <AnimalIcon species={species} />
                </span>
                <span className="max-sm:sr-only">{t(`species.${species}`)}</span>
                <span className="ml-auto min-w-8 text-right font-semibold tabular-nums">
                  {countOf(species)}
                </span>
              </div>
              <div
                className="col-start-2 h-8 sm:h-10 border-b border-line pt-1"
                style={{ gridRow: row + 1 }}
              >
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="size-full overflow-visible"
                >
                  <path d={`${line}L100 100L0 100Z`} className="fill-leaf/10" />
                  <path
                    d={line}
                    vectorEffect="non-scaling-stroke"
                    className="fill-none stroke-leaf stroke-2 [stroke-linejoin:round]"
                  />
                </svg>
              </div>
              <div
                aria-hidden="true"
                className="col-start-3 flex h-8 sm:h-10 flex-col justify-between pt-1 text-xs leading-none tabular-nums"
                style={{ gridRow: row + 1 }}
              >
                <span>{scale}</span>
                <span>0</span>
              </div>
            </div>
          );
        })}
        <div
          style={{ gridRow: `1 / ${shown.length + 1}` }}
          className="relative col-start-2 cursor-crosshair touch-pan-y rounded-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-leaf"
          onPointerMove={(event) => {
            const { left, width } = event.currentTarget.getBoundingClientRect();
            const share = Math.min(1, Math.max(0, (event.clientX - left) / width));
            choose(Math.round(share * last));
          }}
          onPointerDown={(event) => {
            const { left, width } = event.currentTarget.getBoundingClientRect();
            choose(Math.round(((event.clientX - left) / width) * last));
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setChosen(null);
          }}
        >
          <input
            type="range"
            min={0}
            max={last}
            value={index}
            aria-label={t('chart.time')}
            aria-valuetext={[
              time,
              ...shown.map((species) => `${t(`species.${species}`)} ${countOf(species)}`),
            ].join(', ')}
            onChange={(event) => {
              choose(event.target.valueAsNumber);
            }}
            className="sr-only"
          />
          {past && (
            <span className="absolute inset-y-0 w-px bg-ink" style={{ left: `${place}%` }} />
          )}
        </div>
        <div
          aria-hidden="true"
          className="relative col-start-2 h-5 text-xs"
          style={{ gridRow: shown.length + 1 }}
        >
          {marks.map((mark) => (
            <span
              key={mark.number}
              className={`absolute top-1 leading-none tabular-nums ${mark.place > 0 ? (mark.place > 97 ? '-translate-x-full' : '-translate-x-1/2') : ''}`}
              style={{ left: `${mark.place}%` }}
            >
              {mark.number}
            </span>
          ))}
        </div>
        <span
          aria-hidden="true"
          className="col-start-3 pt-1 text-xs leading-none"
          style={{ gridRow: shown.length + 1 }}
        >
          {t(`chart.${unit}`)}
        </span>
      </div>
      {shown.some((species) => TRAITS[species].flock) && (
        <p className="px-2 pt-1 text-sm">{t('chart.flocks')}</p>
      )}
      <details className="px-2 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-leaf underline">
          {t('chart.table')}
        </summary>
        <table className="mb-2 w-full text-right tabular-nums">
          <thead>
            <tr>
              <th className="text-left">{t('chart.species')}</th>
              <th>{t('chart.first')}</th>
              <th>{t('chart.least')}</th>
              <th>{t('chart.most')}</th>
              <th>{t('chart.now')}</th>
            </tr>
          </thead>
          <tbody>
            {SPECIES.map((species) => {
              const { first, least, most } = summarize(history, species);
              return (
                <tr key={species} className="border-t border-line">
                  <th className="py-1 text-left">{t(`species.${species}`)}</th>
                  <td>{first}</td>
                  <td>{Math.min(least, counts[species])}</td>
                  <td>{Math.max(most, counts[species])}</td>
                  <td>{counts[species]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </section>
  );
}
