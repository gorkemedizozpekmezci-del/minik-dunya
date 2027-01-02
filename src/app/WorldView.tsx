import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from 'react';
import { createStore, useStore } from 'zustand';
import type { Language } from '../i18n/index.ts';
import { useI18n } from '../i18n/useI18n.ts';
import { startEngine } from '../live/engine.ts';
import { NOTHING_KNOWN, Visit, type VisitState } from '../online/visit.ts';
import type { BrushSize } from '../sim/index.ts';
import { INITIAL_STATE, Stage, type StageState, type ToolKind } from '../view/stage.ts';
import { AnimalCard } from './AnimalCard.tsx';
import { ChartPanel } from './ChartPanel.tsx';
import { CinemaBar } from './CinemaBar.tsx';
import { Button, PANEL, Toolbar, type PlaySpeed } from './controls.tsx';
import { DisasterBar } from './DisasterBar.tsx';
import { saveFile } from './files.ts';
import { HelpDialog } from './HelpDialog.tsx';
import { Icon } from './icons.tsx';
import { LanguageSelect } from './LanguageSelect.tsx';
import { library } from './library.ts';
import { LogPanel } from './LogPanel.tsx';
import { Minimap } from './Minimap.tsx';
import { createNameOf } from './names.ts';
import { LibraryNotice, NoticeBar } from './NoticeBar.tsx';
import { PeopleCount } from './PeopleCount.tsx';
import { place } from './place.ts';
import { PlaceDialog } from './PlaceDialog.tsx';
import { SettingsPanel } from './SettingsPanel.tsx';
import { VolumeSlider } from './VolumeSlider.tsx';
import { useSound } from './useSound.ts';
import { Population } from './Population.tsx';
import { SkyPanel } from './SkyPanel.tsx';
import { loadChoice, saveChoice } from './stored.ts';
import { cursorText, endingText, refusalText } from './texts.ts';
import { ToolTray } from './ToolTray.tsx';
import { useIdle, useMedia, usePageVisible } from './useBrowser.ts';
import { VisitBar } from './VisitBar.tsx';
import { WorldsDialog } from './WorldsDialog.tsx';

/** Milliseconds between two saves of a world that is on the screen. */
const SAVE_PAUSE = 10_000;

/** Milliseconds without a move until the last buttons go away in cinema mode. */
const IDLE = 4000;

/** Fields where Escape and Ctrl+Z belong to the text. */
const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches('textarea, input:not([type=range], [type=checkbox], [type=file])'));

type Side = 'log' | 'settings';
type Drawer = 'brushes' | 'chart';

/** In the own world, nobody else is there. */
const NO_VISIT = createStore<VisitState>(() => ({
  ...NOTHING_KNOWN,
  connection: { phase: 'here' },
}));

interface WorldViewProps {
  /** Whether it is the world of all, instead of one that is only on this computer. */
  isShared: boolean;
  onLanguage: (language: Language) => void;
}

export function WorldView({ isShared, onLanguage }: WorldViewProps) {
  const { t } = useI18n();
  const map = useRef<HTMLDivElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const worlds = useRef<HTMLDialogElement>(null);
  const [worldsSeen, setWorldsSeen] = useState(false);
  const placeDialog = useRef<HTMLDialogElement>(null);
  const [placeOpened, setPlaceOpened] = useState(0);
  const openPlace = () => {
    worlds.current?.close();
    setPlaceOpened(placeOpened + 1);
    placeDialog.current?.showModal();
  };
  const isInvited = useStore(place, (place) => place.isInvited);
  const invitations = useStore(place, (place) => place.invitations);
  useEffect(() => {
    if (isInvited && !placeDialog.current?.open) placeDialog.current?.showModal();
  }, [isInvited, invitations]);
  const current = useStore(library.store, (library) => library.current);
  const names = useStore(library.store, (library) => library.names);
  const ownName = useStore(library.store, (library) => library.name);
  const worldName = isShared ? t('place.shared') : ownName;
  const notice = useStore(library.store, (library) => library.notice);
  const nameOf = createNameOf(names);
  const [stage, setStage] = useState<Stage | null>(null);
  const [state, setState] = useState<StageState>(INITIAL_STATE);
  const [simple, setSimple] = useState(() => loadChoice('simple') === 'yes');
  /** A new world begins with it, but a change of it is no reason to begin again. */
  const isSimple = useEffectEvent(() => simple);
  useEffect(() => {
    if (!map.current || !current) return;
    const engine = startEngine(current.save.world);
    const created = new Stage(map.current, engine, current.save, isSimple(), setState);
    const disconnect = library.connect(current, created);
    setStage(created);
    return () => {
      disconnect();
      created.dispose();
      setState(INITIAL_STATE);
    };
  }, [current]);

  const visitor = useStore(place, (place) => (isShared ? place.name : null));
  const [visit, setVisit] = useState<Visit | null>(null);
  const { connection, isPaused, refusal, people, name, notes, patience } = useStore(
    visit?.store ?? NO_VISIT,
  );
  useEffect(() => {
    if (!map.current || visitor === null) return;
    const created = new Visit(visitor);
    const shown = new Stage(map.current, created.engine, null, isSimple(), setState);
    setVisit(created);
    setStage(shown);
    return () => {
      shown.dispose();
      setState(INITIAL_STATE);
    };
  }, [visitor]);

  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const [paused, setPaused] = useState(calm);
  const [speed, setSpeed] = useState<PlaySpeed>(1);
  const visible = usePageVisible();
  useEffect(() => {
    visit?.setHidden(!visible);
  }, [visit, visible]);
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

  useEffect(() => {
    stage?.setSimple(simple);
    saveChoice('simple', simple ? 'yes' : 'no');
  }, [stage, simple]);
  const [alwaysDay, setAlwaysDay] = useState(() => loadChoice('day') === 'yes');
  useEffect(() => {
    stage?.setAlwaysDay(alwaysDay);
    saveChoice('day', alwaysDay ? 'yes' : 'no');
  }, [stage, alwaysDay]);

  /** Nothing but the world is on the screen. */
  const [cinema, setCinema] = useState(false);
  useEffect(() => {
    stage?.setBare(cinema);
  }, [stage, cinema]);

  const idle = useIdle(IDLE);

  const sound = useSound(stage, visible && !paused);

  const [side, setSide] = useState<Side | null>(null);
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [brush, setBrush] = useState<ToolKind | null>(null);
  const [size, setSize] = useState<BrushSize>(1);
  useEffect(() => {
    stage?.setTool(brush && { brush, size });
  }, [stage, brush, size]);
  /** Here a panel at the side and a drawer would cover each other. */
  const narrow = useMedia('(max-width: 1023px), (max-height: 500px)');
  /** Until the user decides, it is there where it does not cover much. */
  const [minimap, setMinimap] = useState<boolean | null>(null);
  const showsMinimap = minimap ?? !narrow;
  const buttons = useRef(new Map<Side | Drawer, HTMLButtonElement | null>());

  const { chosen, other, ending, tracking, counts, status, weather, canUndo, cursor } = state;
  const { disaster } = state;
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
    map.current?.focus();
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
  const switchCinema = (on: boolean) => {
    if (on) setBrush(null);
    setCinema(on);
    // The button that was used is gone.
    map.current?.focus();
  };
  const takePhoto = async () => {
    const photo = await stage?.photograph();
    if (!photo) return false;
    saveFile(photo, worldName, 'png');
    return true;
  };
  const onKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (document.querySelector('dialog[open]') || isTextField(event.target)) return;
    const isZ = event.key.toLowerCase() === 'z';
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && isZ) {
      event.preventDefault();
      stage?.undo();
    }
    const isPlain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat;
    // In a list, a letter chooses what begins with it.
    const isList = event.target instanceof HTMLSelectElement;
    if (event.key.toLowerCase() === 'h' && isPlain && !isList) switchCinema(!cinema);
    if (event.key !== 'Escape') return;
    if (cinema) switchCinema(false);
    else if (brush) setBrush(null);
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

  const { phase } = connection;
  const reason = phase === 'over' ? connection.reason : null;
  const problem = reason === 'name' || reason === 'rude' ? reason : null;

  return (
    <div className="fixed inset-0 overflow-hidden">
      <main>
        <div
          ref={map}
          tabIndex={0}
          role="application"
          aria-label={t('map.label')}
          aria-describedby="map-help"
          onKeyDown={onMapKey}
          className={`absolute inset-0 size-full touch-none bg-[#84a852] outline-offset-[-4px] select-none ${cinema && idle ? 'cursor-none outline-none' : brush ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
        />
        <p id="map-help" hidden>
          {t('map.help')}
        </p>

        {/* Hidden, not taken away: so everything is as it was afterwards. */}
        <div className={cinema ? 'hidden' : 'contents'}>
          <div className="pointer-events-none absolute inset-x-2 top-2 space-y-2">
            <header className="flex items-start justify-between gap-2">
              <div className={`pointer-events-auto px-2 py-1.5 sm:px-3 ${PANEL}`}>
                <div className="sm:flex sm:items-center sm:justify-between sm:gap-4">
                  <div className="flex flex-wrap items-center gap-x-2 sm:gap-x-4">
                    <h1 className="font-serif text-lg leading-tight font-semibold max-[400px]:text-base">
                      {/* It should always be clear whether others can see it. */}
                      {t(isShared ? 'place.shared' : 'app.name')}
                    </h1>
                    {isShared && phase === 'here' && name !== '' && (
                      <PeopleCount count={people} name={name} />
                    )}
                  </div>
                  <SkyPanel
                    season={state.season}
                    night={state.night}
                    weather={weather}
                    wind={state.wind}
                  />
                </div>
              </div>
              <div className={`pointer-events-auto flex shrink-0 items-center p-1 ${PANEL}`}>
                <LanguageSelect onLanguage={onLanguage} />
                <Button
                  aria-label={t('sound.label')}
                  title={t(sound.status === 'broken' ? 'sound.broken' : 'sound.label')}
                  aria-pressed={sound.status === 'on'}
                  aria-disabled={sound.status === 'broken'}
                  onClick={sound.toggle}
                  className="aria-disabled:opacity-60 max-[400px]:min-w-9"
                >
                  <Icon shape={sound.status === 'on' ? 'sound' : 'muted'} />
                </Button>
                {/* On a phone there is no room for it here. It is always in the settings. */}
                {sound.status === 'on' && (
                  <VolumeSlider
                    volume={sound.volume}
                    onVolume={sound.setVolume}
                    className="mx-2 w-24 max-md:hidden"
                  />
                )}
                <Button
                  aria-label={t(isShared ? 'place.open' : 'worlds.open')}
                  title={t(isShared ? 'place.open' : 'worlds.open')}
                  onClick={() => {
                    if (isShared) {
                      openPlace();
                      return;
                    }
                    library.tell(null);
                    void library.list();
                    setWorldsSeen(true);
                    worlds.current?.showModal();
                  }}
                  className="max-[400px]:min-w-9"
                >
                  <Icon shape={isShared ? 'people' : 'world'} />
                </Button>
                <Button
                  aria-label={t('controls.help')}
                  title={t('controls.help')}
                  onClick={() => help.current?.showModal()}
                  className="max-[400px]:min-w-9"
                >
                  ?
                </Button>
              </div>
            </header>
            <Population counts={counts} />
            {disaster && (
              <DisasterBar
                kind={disaster.kind}
                onVisit={
                  disaster.kind === 'tornado' || disaster.kind === 'quake'
                    ? () => stage?.visit(disaster.at)
                    : null
                }
                wait={patience.calm}
                onCalm={() => {
                  stage?.calm();
                  // The button that was used is about to go.
                  map.current?.focus();
                }}
              />
            )}
            {isShared && (
              <VisitBar
                connection={connection}
                isPaused={isPaused}
                onRetry={() => visit?.retry()}
                onName={openPlace}
              />
            )}
            {notice && <LibraryNotice notice={notice} className="mx-auto" />}
            {refusal && (
              <NoticeBar
                text={refusalText(t, refusal)}
                error
                onClose={() => visit?.closeRefusal()}
                className="mx-auto"
              />
            )}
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
                    // The names of animals are not shared, so nobody else would know them.
                    onName={isShared ? null : (name) => void library.nameAnimal(chosen.id, name)}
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
                  visitors={isShared ? notes : null}
                  nameOf={nameOf}
                  onVisit={(at) => stage?.visit(at)}
                  onClose={closeSide}
                />
              )}
              {side === 'settings' && (
                <SettingsPanel
                  // The nature of a shared world belongs to all.
                  settings={isShared ? null : state.settings}
                  onChange={(settings) => stage?.setSettings(settings)}
                  sound={sound}
                  alwaysDay={alwaysDay}
                  onAlwaysDay={setAlwaysDay}
                  simple={simple}
                  capable={state.capable}
                  onSimple={setSimple}
                  onClose={closeSide}
                />
              )}
              <div
                className={`pointer-events-auto ml-auto flex shrink-0 flex-col p-1 short:flex-row ${PANEL}`}
              >
                {drawerButton('brushes', 'brush', t('tools.label'))}
                {!isShared && drawerButton('chart', 'chart', t('chart.title'))}
                <Button
                  aria-label={t('minimap.label')}
                  title={t('minimap.label')}
                  aria-pressed={showsMinimap}
                  onClick={() => {
                    setMinimap(!showsMinimap);
                  }}
                >
                  <Icon shape="minimap" />
                </Button>
                {sideButton('log', 'log', t('log.title'))}
                {sideButton('settings', 'settings', t('settings.title'))}
                <Button
                  aria-label={t('cinema.label')}
                  title={`${t('cinema.label')} (H)`}
                  onClick={() => {
                    switchCinema(true);
                  }}
                  // On a phone, a drawer needs the room.
                  className={drawer ? 'max-sm:hidden' : ''}
                >
                  <Icon shape="cinema" />
                </Button>
              </div>
            </div>
          </div>

          {showsMinimap && !cinema && (
            <Minimap
              stage={stage}
              // Drawers and panels need the room more.
              className={`absolute bottom-17 left-2 w-40 lg:bottom-2 lg:w-60 short:bottom-2 short:w-32 ${drawer ? 'max-xl:hidden' : ''} ${side ? 'max-sm:hidden' : ''}`}
            />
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
                disaster={disaster?.kind ?? null}
                canUndo={canUndo}
                patience={patience}
                onBrush={setBrush}
                onSize={setSize}
                onWeather={(next) => stage?.setWeather(next)}
                onDisaster={(kind) => stage?.startDisaster(kind)}
                onCalm={() => stage?.calm()}
                onUndo={() => stage?.undo()}
              />
            )}
            <Toolbar
              paused={paused}
              // A world of many has only one time.
              speed={isShared ? null : speed}
              onPause={togglePause}
              onSpeed={setSpeed}
              onZoom={(direction) => stage?.zoom(direction)}
              onNeighbor={(direction) => stage?.chooseNeighbor(direction)}
            />
          </div>
        </div>
        {cinema && (
          <>
            {notice && <LibraryNotice notice={notice} className="absolute top-2 left-2" />}
            <CinemaBar
              idle={idle}
              onPhoto={takePhoto}
              onClose={() => {
                switchCinema(false);
              }}
            />
          </>
        )}

        {status !== 'running' &&
          (status === 'failed' || phase === 'connecting' || phase === 'here') && (
            <p
              role={status === 'failed' ? 'alert' : undefined}
              className={`absolute top-1/2 left-1/2 w-max max-w-[90vw] -translate-1/2 px-4 py-3 ${PANEL}`}
            >
              {t(status === 'failed' ? 'app.failed' : 'app.loading')}
            </p>
          )}

        {/* Only whom you follow and how it ended: what it does changes too often to be read out. */}
        <p role="status" className="sr-only">
          {cursor
            ? cursorText(t, cursor)
            : chosen
              ? ending
                ? endingText(t, nameOf, chosen, ending, other)
                : t('card.following', {
                    name: nameOf(chosen.id),
                    species: t(`species.${chosen.species}`),
                  })
              : cinema && t('cinema.open')}
        </p>
      </main>
      <HelpDialog ref={help} />
      <WorldsDialog
        ref={worlds}
        seen={worldsSeen}
        onSwitch={() => {
          map.current?.focus();
        }}
        onPlace={openPlace}
      />
      <PlaceDialog
        ref={placeDialog}
        opened={placeOpened}
        problem={problem}
        name={phase === 'here' ? name : ''}
      />
    </div>
  );
}
