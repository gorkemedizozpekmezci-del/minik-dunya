import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useStore } from 'zustand';
import { useI18n } from '../i18n/useI18n.ts';
import { writeLink } from '../share/link.ts';
import { MAX_FILE, toSaveData, type Save } from '../share/save.ts';
import { MAX_WORLD_NAME } from '../share/text.ts';
import { TICKS_PER_YEAR } from '../sim/index.ts';
import { WORLD_IDS, readyWorld, type WorldId } from '../worlds/index.ts';
import { Button, DIALOG } from './controls.tsx';
import { MapPreview } from './Drawing.tsx';
import { Icon } from './icons.tsx';
import { library, type Item } from './library.ts';
import { NameField } from './NameField.tsx';
import { NoticeBar } from './NoticeBar.tsx';

interface WorldsDialogProps {
  ref: RefObject<HTMLDialogElement | null>;
  /** Another world is on the screen now. */
  onSwitch: () => void;
}

/** A new world on the same map is another story every time. */
export const newWorld = (id: WorldId) => readyWorld(id, Math.floor(Math.random() * 2 ** 32));

function download({ name, ...save }: Save): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(toSaveData({ name, ...save }))], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  // Some characters are not allowed in the names of files.
  link.download = `${name.replace(/[\\/:*?"<>|.]+/g, '-')}.minik-dunya.json`;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

export function WorldsDialog({ ref, onSwitch }: WorldsDialogProps) {
  const { t } = useI18n();
  const items = useStore(library.store, (state) => state.items);
  const current = useStore(library.store, (state) => state.current);
  const notice = useStore(library.store, (state) => state.notice);
  const file = useRef<HTMLInputElement>(null);
  const maps = useMemo(() => WORLD_IDS.map((id) => ({ id, map: readyWorld(id, 0) })), []);
  const go = async (change: Promise<boolean>) => {
    if (!(await change)) return;
    ref.current?.close();
    onSwitch();
  };
  const load = async (chosen: File) => {
    if (chosen.size > MAX_FILE) {
      library.tell({ text: 'notice.large', error: true });
      return;
    }
    await go(library.import(await chosen.text(), t('worlds.imported')));
  };
  return (
    <dialog ref={ref} aria-labelledby="worlds-title" className={DIALOG}>
      <h2 id="worlds-title" className="font-serif text-2xl font-semibold">
        {t('worlds.title')}
      </h2>
      {notice && <NoticeBar notice={notice} className="mt-2" />}
      <h3 className="mt-3 font-serif text-lg font-semibold">{t('worlds.mine')}</h3>
      <p className="text-sm">{t('worlds.mine.body')}</p>
      <ul className="mt-2 space-y-2">
        {items.map((item) => (
          <SavedWorld
            key={item.id}
            item={item}
            isCurrent={item.id === current?.id}
            onOpen={() => {
              if (item.id !== null) void go(library.resume(item.id));
            }}
          />
        ))}
      </ul>
      <Button
        onClick={() => file.current?.click()}
        className="mt-2 gap-2 border border-field px-3 text-sm"
      >
        <Icon shape="upload" />
        {t('worlds.import')}
      </Button>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="file"
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen) void load(chosen);
          // The same file can be chosen again.
          event.target.value = '';
        }}
      />

      <h3 className="mt-5 font-serif text-lg font-semibold">{t('worlds.new')}</h3>
      <p className="text-sm">{t('worlds.new.body')}</p>
      <ul className="mt-2 grid grid-cols-2 gap-3">
        {maps.map(({ id, map }) => (
          <li key={id} className="flex">
            <button
              type="button"
              aria-describedby={`world-${id}`}
              onClick={() => {
                void go(library.begin(t(`world.${id}`), newWorld(id)));
              }}
              className="flex w-full flex-col rounded-lg border border-field bg-white p-2 text-left hover:border-leaf hover:bg-leaf/5"
            >
              <MapPreview map={map} />
              <span className="mt-2 font-serif text-lg font-semibold text-leaf">
                {t(`world.${id}`)}
              </span>
              <span id={`world-${id}`} className="text-sm">
                {t(`world.${id}.body`)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <form method="dialog" className="mt-4 flex justify-end">
        <Button type="submit" className="border border-field px-4">
          {t('worlds.close')}
        </Button>
      </form>
    </dialog>
  );
}

interface SavedWorldProps {
  item: Item;
  isCurrent: boolean;
  onOpen: () => void;
}

function SavedWorld({ item: { id, savedAt, save }, isCurrent, onOpen }: SavedWorldProps) {
  const { t, date } = useI18n();
  const [mode, setMode] = useState<'name' | 'link' | 'delete' | null>(null);
  const row = useRef<HTMLLIElement>(null);
  const name = save?.name ?? t('worlds.unreadable');
  const onDownload = async (listed: Save) => {
    // The open world has gone on since the list was made.
    download((isCurrent ? await library.capture() : null) ?? listed);
  };
  const action = (
    label: string,
    shape: 'edit' | 'link' | 'download' | 'remove',
    onClick: () => void,
  ): ReactNode => (
    <Button aria-label={label} title={label} onClick={onClick} data-action={shape}>
      <Icon shape={shape} />
    </Button>
  );
  /** Goes back to the button that was used. */
  const leave = (shape: string) => {
    setMode(null);
    requestAnimationFrame(() =>
      row.current?.querySelector<HTMLElement>(`[data-action=${shape}]`)?.focus(),
    );
  };
  return (
    <li
      ref={row}
      aria-label={name}
      className={`rounded-lg border bg-white p-2 ${isCurrent ? 'border-2 border-leaf' : 'border-field'}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex min-w-48 flex-1 items-center gap-3">
          {save && (
            <div className="w-16 shrink-0">
              <MapPreview map={save.world} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            {mode === 'name' ? (
              <NameField
                label={t('worlds.name')}
                value={name}
                max={MAX_WORLD_NAME}
                onSave={(text) => void library.rename(id, text)}
                onDone={(here) => {
                  if (here) leave('edit');
                  else setMode(null);
                }}
              />
            ) : save && !isCurrent ? (
              <button
                type="button"
                onClick={onOpen}
                className="min-h-8 max-w-full text-left font-semibold break-words text-leaf underline"
              >
                {name}
              </button>
            ) : (
              <p className="font-semibold break-words">{name}</p>
            )}
            <p className="text-sm">
              {isCurrent && <strong>{t('worlds.current')} · </strong>}
              {save &&
                `${t('log.year', { year: Math.floor(save.world.tick / TICKS_PER_YEAR) + 1 })} · `}
              {date(savedAt)}
            </p>
          </div>
        </div>
        {mode !== 'name' && (
          <div className="ml-auto flex">
            {save && (
              <>
                {action(t('worlds.rename'), 'edit', () => {
                  setMode('name');
                })}
                {action(t('worlds.link'), 'link', () => {
                  setMode(mode === 'link' ? null : 'link');
                })}
                {action(t('worlds.download'), 'download', () => {
                  void onDownload(save);
                })}
              </>
            )}
            {!isCurrent &&
              action(t('worlds.delete'), 'remove', () => {
                setMode(mode === 'delete' ? null : 'delete');
              })}
          </div>
        )}
      </div>
      {mode === 'link' && save && <LinkBox save={save} />}
      {mode === 'delete' && id !== null && (
        <div role="group" aria-label={t('worlds.delete')} className="mt-1 text-sm">
          <p>{t('worlds.delete.sure')}</p>
          <div className="mt-1 flex gap-2">
            <Button
              onClick={() => void library.remove(id)}
              className="border border-field bg-[#a02c1c] px-3 text-white hover:bg-[#832215]"
            >
              {t('worlds.delete.yes')}
            </Button>
            <Button
              onClick={() => {
                leave('remove');
              }}
              className="border border-field px-3"
            >
              {t('worlds.delete.no')}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** The link to a world as it began: its map, its seed and its settings. */
function LinkBox({ save: { start, world } }: { save: Save }) {
  const { t } = useI18n();
  const [asItIs, setAsItIs] = useState(false);
  const [link, setLink] = useState('');
  const [result, setResult] = useState<'copied' | 'manual' | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const changed = world.terrain.some((kind, at) => kind !== start.terrain[at]);
  useEffect(() => {
    let old = false;
    const { seed, size, settings } = world;
    const terrain = asItIs ? world.terrain : start.terrain;
    void writeLink({ seed, size, settings, terrain, animals: start.animals }).then((hash) => {
      if (!old) setLink(new URL(hash, window.location.href).href);
    });
    return () => {
      old = true;
    };
  }, [start, world, asItIs]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setResult('copied');
    } catch {
      field.current?.select();
      setResult('manual');
    }
  };
  return (
    <div className="mt-1 text-sm">
      <p>{t('worlds.link.body')}</p>
      {changed && (
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            checked={asItIs}
            onChange={(event) => {
              setAsItIs(event.target.checked);
              setResult(null);
            }}
            className="size-5 shrink-0 accent-leaf"
          />
          {t('worlds.link.asItIs')}
        </label>
      )}
      <div className="mt-1 flex gap-2">
        <input
          ref={field}
          readOnly
          aria-label={t('worlds.link.address')}
          value={link}
          onFocus={(event) => {
            event.target.select();
          }}
          className="min-h-11 w-full min-w-0 rounded-lg border border-field bg-white px-2"
        />
        <Button onClick={() => void copy()} className="shrink-0 border border-field px-3">
          {t('worlds.link.copy')}
        </Button>
      </div>
      <p role="status" className="min-h-5 font-semibold">
        {result && t(`worlds.link.${result}`)}
      </p>
    </div>
  );
}
