import { useState, type ReactNode } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import type { Entry } from '../live/chronicle.ts';
import type { VisitorNote } from '../together/notes.ts';
import { Button, PANEL } from './controls.tsx';
import { Icon } from './icons.tsx';
import type { NameOf } from './names.ts';
import { useNow } from './useBrowser.ts';
import { noteText, visitorText, whenText } from './texts.ts';

/** Milliseconds until the times are brought up to date. */
const NOW_PAUSE = 10_000;

interface LogPanelProps {
  entries: readonly Entry[];
  /** What visitors have done, from the oldest to the newest, or `null` if there are none. */
  visitors: readonly VisitorNote[] | null;
  nameOf: NameOf;
  onVisit: (at: number) => void;
  onClose: () => void;
}

export function LogPanel({ entries, visitors, nameOf, onVisit, onClose }: LogPanelProps) {
  const { t, ago } = useI18n();
  const now = useNow(NOW_PAUSE);
  const [part, setPart] = useState<'visitors' | 'nature'>('visitors');
  const shown = visitors && part === 'visitors' ? visitors : null;
  const rows = shown
    ? shown.toReversed().map((note) => (
        <Row key={note.seq} when={ago(now - note.time)} at={note.at} onVisit={onVisit}>
          {visitorText(t, note)}
        </Row>
      ))
    : entries.map(({ id, tick, at, note }) => (
        <Row key={id} when={whenText(t, tick)} at={at} onVisit={onVisit}>
          {noteText(t, nameOf, note)}
        </Row>
      ));
  return (
    <section
      aria-label={t('log.title')}
      className={`pointer-events-auto flex max-h-[38dvh] w-72 max-w-full flex-col p-1 sm:max-h-[60dvh] ${PANEL}`}
    >
      <div className="flex items-center justify-between pl-2">
        <h2 className="font-serif text-lg font-semibold">{t('log.title')}</h2>
        <Button aria-label={t('log.close')} title={t('log.close')} onClick={onClose}>
          <Icon shape="close" />
        </Button>
      </div>
      {visitors && (
        <div role="group" aria-label={t('visitors.choice')} className="flex pb-1">
          {(['visitors', 'nature'] as const).map((option) => (
            <Button
              key={option}
              aria-pressed={option === part}
              onClick={() => {
                setPart(option);
              }}
              className="flex-1 text-sm"
            >
              {t(option === 'visitors' ? 'visitors.title' : 'visitors.nature')}
            </Button>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="px-2 pb-2 text-sm">{t(shown ? 'visitors.empty' : 'log.empty')}</p>
      ) : (
        <ol tabIndex={0} aria-label={t('log.title')} className="overflow-y-auto text-sm">
          {rows}
        </ol>
      )}
    </section>
  );
}

interface RowProps {
  when: string;
  /** Where it was, or `null` if it was everywhere. */
  at: number | null;
  onVisit: (at: number) => void;
  children: ReactNode;
}

function Row({ when, at, onVisit, children }: RowProps) {
  const { t } = useI18n();
  const content = (
    <>
      <span className="w-20 shrink-0 leading-tight">{when}</span>
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </>
  );
  const layout = 'flex min-h-11 w-full items-center gap-2 px-2 py-1 text-left';
  return (
    <li className="border-t border-line">
      {at === null ? (
        <p className={layout}>{content}</p>
      ) : (
        <button
          type="button"
          title={t('log.show')}
          onClick={() => {
            onVisit(at);
          }}
          className={`${layout} rounded-lg font-semibold text-leaf hover:bg-leaf/10`}
        >
          {content}
        </button>
      )}
    </li>
  );
}
