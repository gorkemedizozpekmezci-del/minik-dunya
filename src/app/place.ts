import { createStore } from 'zustand/vanilla';
import { createI18n } from '../i18n/index.ts';
import { isLink } from '../share/link.ts';
import { cleanName } from '../share/text.ts';
import { MAX_PLAYER_NAME } from '../together/names.ts';
import { loadLanguage } from './language.ts';
import { library } from './library.ts';
import { newWorld } from './newWorld.ts';
import { loadChoice, saveChoice } from './stored.ts';

/** In `own`, everything stays in this browser. Only `shared` uses the network. */
export type Mode = 'own' | 'shared';

export interface Place {
  /** What others see in the shared world. Can be empty elsewhere. */
  name: string;
  /** `null` as long as the user has not chosen yet. */
  mode: Mode | null;
  /** Whether the user came for the shared world. */
  isInvited: boolean;
  /** How many invitations there were. Another one can come while the last one is being closed. */
  invitations: number;
}

/** The end of an address that invites to the shared world. */
export const INVITATION = '#toplu';

const loadMode = (): Mode | null => {
  const mode = loadChoice('mode');
  return mode === 'own' || mode === 'shared' ? mode : null;
};

/** Where the user is. */
export const place = createStore<Place>(() => ({
  name: cleanName(loadChoice('name') ?? '', MAX_PLAYER_NAME),
  mode: null,
  isInvited: false,
  invitations: 0,
}));

function keep(name: string, mode: Mode): void {
  saveChoice('name', name);
  saveChoice('mode', mode);
  place.setState({ name, mode, isInvited: false });
}

/** To save a world takes a moment. Whoever goes on in the meantime gets there after that. */
let moving: Promise<void> = Promise.resolve();
const move = (way: () => Promise<void>): Promise<void> => (moving = moving.then(way, way));

/** Goes to the own worlds, and to the one of a link if there is one. */
export function enterOwn(name = place.getState().name, hash = ''): Promise<void> {
  return move(async () => {
    const { t } = createI18n(loadLanguage());
    const isThere = place.getState().mode === 'own';
    keep(name, 'own');
    if (isThere) await library.follow(hash, t('worlds.shared'));
    else {
      await library.start(hash, () => [t('world.lakes'), newWorld('lakes')], t('worlds.shared'));
    }
  });
}

/** The own world is saved before anything else happens. */
export function enterShared(name: string): Promise<void> {
  return move(async () => {
    await library.close();
    keep(name, 'shared');
  });
}

/**
 * Follows the end of an address. Only who has been in the shared world before goes there without being
 * asked again: nobody should be seen by others, or use the network, because of a link.
 */
export function followAddress(hash: string): void {
  const { name, mode, invitations } = place.getState();
  const last = mode ?? loadMode();
  if (isLink(hash)) void enterOwn(name, hash);
  else if (last === 'shared' && name !== '') void enterShared(name);
  else if (hash === INVITATION) {
    place.setState({ isInvited: true, invitations: invitations + 1 });
  } else if (last === 'own' && mode === null) void enterOwn(name);
}
