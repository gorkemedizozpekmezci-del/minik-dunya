import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from 'react';
import { useStore } from 'zustand';
import { LANGUAGES, LANGUAGE_NAMES, createI18n, type Language } from '../i18n/index.ts';
import { I18nContext } from '../i18n/useI18n.ts';
import { SPECIES, type Brush, type BrushSize } from '../sim/index.ts';
import { INITIAL_STATE, Stage, type StageState } from '../view/stage.ts';
import { AnimalCard } from './AnimalCard.tsx';
import { ChartPanel } from './ChartPanel.tsx';
import { Button, PANEL, Toolbar, type PlaySpeed } from './controls.tsx';
import { AnimalIcon } from './Drawing.tsx';
import { HelpDialog } from './HelpDialog.tsx';
import { Icon } from './icons.tsx';
import { loadLanguage, saveLanguage } from './language.ts';
import { library } from './library.ts';
import { LogPanel } from './LogPanel.tsx';
import { createNameOf } from './names.ts';
import { NoticeBar } from './NoticeBar.tsx';
import { SettingsPanel } from './SettingsPanel.tsx';
import { cursorText, endingText } from './texts.ts';
import { ToolTray } from './ToolTray.tsx';
import { useMedia, usePageVisible } from './useBrowser.ts';
import { WorldsDialog } from './WorldsDialog.tsx';

/** Milliseconds between two saves of a world that is on the screen. */
const SAVE_PAUSE = 10_000;

/** Fields where Escape and Ctrl+Z belong to the text. */
const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches('textarea, input:not([type=range], [type=checkbox], [type=file])'));

type Side = 'log' | 'settings';
type Drawer = 'brushes' | 'chart';

export function App() {
  const [language, setLanguage] = useState<Language>(loadLanguage);
  const i18n = createI18n(language);
  const { t } = i18n;
  const title = `${t('app.name')} – ${t('app.tagline')}`;
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = title;
    saveLanguage(language);
  }, [language, title]);

  const canvas = useRef<HTMLCanvasElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const worlds = useRef<HTMLDialogElement>(null);
  const current = useStore(library.store, (library) => library.current);
  const names = useStore(library.store, (library) => library.names);
  const notice = useStore(library.store, (library) => library.notice);
  const nameOf = createNameOf(names);
  const [stage, setStage] = useState<Stage | null>(null);
  const [state, setState] = useState<StageState>(INITIAL_STATE);
  useEffect(() => {
    if (!canvas.current || !current) return;
    const created = new Stage(canvas.current, current.save, setState);
    const disconnect = library.connect(current, created);
    setStage(created);
    return () => {
      disconnect();
      created.dispose();
      setState(INITIAL_STATE);
    };
  }, [current]);

  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const [paused, setPaused] = useState(calm);
  const [speed, setSpeed] = useState<PlaySpeed>(1);
  const visible = usePageVisible();
  useEffect(() => {
    stage?.setSpeed(paused || !visible ? 0 : speed);
  }, [stage, paused, visible, speed]);
  useEffect(() => {
    if (!visible) {
      // This may be the last chance.
      void library.save();
      return;
    }
    const timer = setInterval(() => void library.save(), SAVE_PAUSE);
    return () => {
      clearInterval(timer);
    };
  }, [visible]);
  useEffect(() => {
    stage?.setLively(!calm);
  }, [stage, calm]);

  const [side, setSide] = useState<Side | null>(null);
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [brush, setBrush] = useState<Brush | null>(null);
  const [size, setSize] = useState<BrushSize>(1);
  useEffect(() => {
    stage?.setTool(brush && { brush, size });
  }, [stage, brush, size]);
  /** Here a panel at the side and a drawer would cover each other. */
  const narrow = useMedia('(max-width: 1023px), (max-height: 500px)');
  const buttons = useRef(new Map<Side | Drawer, HTMLButtonElement | null>());

  const { chosen, other, ending, tracking, counts, status, weather, canUndo, cursor } = state;
  const togglePause = () => {
    setPaused(!paused);
  };
  const onMapKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === ' ') togglePause();
    else if (event.key === '+' || event.key === '=') stage?.zoom(1);
    else if (event.key === '-') stage?.zoom(-1);
    else if (event.key.toLowerCase() === 'n') stage?.chooseNeighbor(event.shiftKey ? -1 : 1);
    else return;
    event.preventDefault();
  };
  const stopFollowing = () => {
    stage?.choose(0);
    // The button that was used is gone.
    canvas.current?.focus();
  };

  const openDrawer = (next: Drawer | null) => {
    if (next !== 'brushes') setBrush(null);
    setDrawer(next);
    if (narrow && next) setSide(null);
  };
  const openSide = (next: Side | null) => {
    setSide(next);
    if (narrow && next) openDrawer(null);
  };
  const closeDrawer = () => {
    openDrawer(null);
    if (drawer) buttons.current.get(drawer)?.focus();
  };
  const closeSide = () => {
    openSide(null);
    if (side) buttons.current.get(side)?.focus();
  };
  const onKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (document.querySelector('dialog[open]') || isTextField(event.target)) return;
    const isZ = event.key.toLowerCase() === 'z';
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && isZ) {
      event.preventDefault();
      stage?.undo();
    }
    if (event.key !== 'Escape') return;
    if (brush) setBrush(null);
    else if (drawer) closeDrawer();
    else if (chosen) stopFollowing();
    else if (side) closeSide();
  });
  // On the window: Safari does not focus a button that is clicked, so the focus may be nowhere.
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const panelButton = (
    panel: Side | Drawer,
    shape: ComponentProps<typeof Icon>['shape'],
    label: string,
    open: boolean,
    onClick: () => void,
  ) => (
    <Button
      ref={(button) => {
        buttons.current.set(panel, button);
      }}
      aria-label={label}
      title={label}
      aria-expanded={open}
      onClick={onClick}
      className="aria-expanded:bg-leaf aria-expanded:text-white"
    >
      <Icon shape={shape} />
    </Button>
  );
  const sideButton = (panel: Side, shape: ComponentProps<typeof Icon>['shape'], label: string) =>
    panelButton(panel, shape, label, side === panel, () => {
      openSide(side === panel ? null : panel);
    });
  const drawerButton = (
    panel: Drawer,
    shape: ComponentProps<typeof Icon>['shape'],
    label: string,
  ) =>
    panelButton(panel, shape, label, drawer === panel, () => {
      openDrawer(drawer === panel ? null : panel);
    });

  return (
    <I18nContext value={i18n}>
      <div className="fixed inset-0 overflow-hidden">
        <main>
          <canvas
            ref={canvas}
            tabIndex={0}
            role="application"
            aria-label={t('map.label')}
            aria-describedby="map-help"
            onKeyDown={onMapKey}
            className={`absolute inset-0 size-full touch-none bg-[#84a852] outline-offset-[-4px] select-none ${brush ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
          />
          <p id="map-help" hidden>
            {t('map.help')}
          </p>

          <div className="pointer-events-none absolute inset-x-2 top-2 space-y-2">
            <header className="flex items-start justify-between gap-2">
              <div className={`pointer-events-auto px-3 py-1.5 ${PANEL}`}>
                <h1 className="font-serif text-lg leading-tight font-semibold">{t('app.name')}</h1>
                <dl
                  aria-label={t('counts.label')}
                  className="grid grid-cols-2 gap-x-3 text-sm sm:flex sm:gap-x-4"
                >
                  {SPECIES.map((species) => (
                    <div
                      key={species}
                      title={t(`species.${species}`)}
                      className="flex h-5 items-center gap-1.5"
                    >
                      <dt className="flex w-5 justify-center">
                        <AnimalIcon species={species} />
                        <span className="sr-only">{t(`species.${species}`)}</span>
                      </dt>
                      <dd className="min-w-6 font-semibold tabular-nums">{counts[species]}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className={`pointer-events-auto flex items-center p-1 ${PANEL}`}>
                <select
                  aria-label={t('app.language')}
                  value={language}
                  onChange={(event) => {
                    setLanguage(event.target.value as Language);
                  }}
                  className="min-h-11 rounded-lg bg-paper px-2"
                >
                  {LANGUAGES.map((option) => (
                    <option key={option} value={option}>
                      {LANGUAGE_NAMES[option]}
                    </option>
                  ))}
                </select>
                <Button
                  aria-label={t('worlds.open')}
                  title={t('worlds.open')}
                  onClick={() => {
                    library.tell(null);
                    void library.list();
                    worlds.current?.showModal();
                  }}
                >
                  <Icon shape="world" />
                </Button>
                <Button
                  aria-label={t('controls.help')}
                  title={t('controls.help')}
                  onClick={() => help.current?.showModal()}
                >
                  ?
                </Button>
              </div>
            </header>
            {notice && <NoticeBar notice={notice} className="mx-auto" />}
            <div className="flex items-start justify-between gap-2">
              {/* On a phone there is only room for one of the card, the panels and the drawers. */}
              <div
                className={`min-w-0 flex-1 ${side || drawer ? 'max-sm:hidden short:hidden' : ''}`}
              >
                {chosen && (
                  <AnimalCard
                    key={chosen.id}
                    animal={chosen}
                    nameOf={nameOf}
                    onName={(name) => void library.nameAnimal(chosen.id, name)}
                    other={other}
                    ending={ending}
                    tracking={tracking}
                    onTracking={(on) => {
                      if (on) setBrush(null);
                      stage?.setTracking(on);
                    }}
                    onClose={stopFollowing}
                  />
                )}
              </div>
              {side === 'log' && (
                <LogPanel
                  entries={state.entries}
                  nameOf={nameOf}
                  onVisit={(at) => stage?.visit(at)}
                  onClose={closeSide}
                />
              )}
              {side === 'settings' && (
                <SettingsPanel
                  settings={state.settings}
                  onChange={(settings) => stage?.setSettings(settings)}
                  onClose={closeSide}
                />
              )}
              <div
                className={`pointer-events-auto ml-auto flex shrink-0 flex-col p-1 short:flex-row ${PANEL}`}
              >
                {drawerButton('brushes', 'brush', t('tools.label'))}
                {drawerButton('chart', 'chart', t('chart.title'))}
                {sideButton('log', 'log', t('log.title'))}
                {sideButton('settings', 'settings', t('settings.title'))}
              </div>
            </div>
          </div>

          {status !== 'running' && (
            <p
              role={status === 'failed' ? 'alert' : undefined}
              className={`absolute top-1/2 left-1/2 w-max max-w-[90vw] -translate-1/2 px-4 py-3 ${PANEL}`}
            >
              {t(status === 'failed' ? 'app.failed' : 'app.loading')}
            </p>
          )}

          <div className="pointer-events-none absolute inset-x-1 bottom-2 flex flex-col items-center gap-2">
            {drawer === 'chart' && (
              <ChartPanel history={state.history} counts={counts} onClose={closeDrawer} />
            )}
            {drawer === 'brushes' && (
              <ToolTray
                brush={brush}
                size={size}
                weather={weather}
                canUndo={canUndo}
                onBrush={setBrush}
                onSize={setSize}
                onWeather={(next) => stage?.setWeather(next)}
                onUndo={() => stage?.undo()}
              />
            )}
            <Toolbar
              paused={paused}
              speed={speed}
              onPause={togglePause}
              onSpeed={setSpeed}
              onZoom={(direction) => stage?.zoom(direction)}
              onNeighbor={(direction) => stage?.chooseNeighbor(direction)}
            />
          </div>

          {/* Only whom you follow and how it ended: what it does changes too often to be read out. */}
          <p role="status" className="sr-only">
            {cursor
              ? cursorText(t, cursor)
              : chosen &&
                (ending
                  ? endingText(t, nameOf, chosen, ending, other)
                  : t('card.following', {
                      name: nameOf(chosen.id),
                      species: t(`species.${chosen.species}`),
                    }))}
          </p>
        </main>
        <HelpDialog ref={help} />
        <WorldsDialog
          ref={worlds}
          onSwitch={() => {
            canvas.current?.focus();
          }}
        />
      </div>
    </I18nContext>
  );
}
