import { beforeEach, describe, expect, it, vi } from 'vitest';
import { library } from './library.ts';
import { INVITATION, enterShared, followAddress, place } from './place.ts';
import { loadChoice, saveChoice } from './stored.ts';

const LINK = '#world=abc';
const kept = new Map<string, string>();
const done: string[] = [];

beforeEach(() => {
  kept.clear();
  done.length = 0;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  vi.spyOn(library, 'start').mockImplementation((hash) => {
    done.push(`start ${hash}`);
    return Promise.resolve();
  });
  vi.spyOn(library, 'follow').mockImplementation((hash) => {
    done.push(`follow ${hash}`);
    return Promise.resolve();
  });
  vi.spyOn(library, 'close').mockImplementation(() => {
    done.push(`close in ${place.getState().mode}`);
    return Promise.resolve();
  });
  place.setState({ name: '', mode: null, isInvited: false });
});

const settle = () => new Promise((resolve) => setTimeout(resolve));
/** Opens the page as it would be after these choices. */
const open = async (hash: string, mode?: string, name = '') => {
  if (mode) saveChoice('mode', mode);
  place.setState({ name });
  followAddress(hash);
  await settle();
  return place.getState();
};

describe('where a page begins', () => {
  it('asks whoever is there for the first time, and starts no world yet', async () => {
    expect(await open('')).toMatchObject({ mode: null, isInvited: false });
    expect(await open('', 'nonsense')).toMatchObject({ mode: null });
    expect(done).toEqual([]);
  });

  it('goes where the user was the last time', async () => {
    expect(await open('', 'own')).toMatchObject({ mode: 'own' });
    expect(done).toEqual(['start ']);
    place.setState({ mode: null });
    expect(await open('', 'shared', 'Ada')).toMatchObject({ mode: 'shared', name: 'Ada' });
  });

  it('asks again when there is no name for the shared world', async () => {
    expect((await open('', 'shared')).mode).toBeNull();
  });

  it('opens the world of a link without a question, and never online', async () => {
    for (const mode of [undefined, 'own', 'shared']) {
      place.setState({ mode: null });
      expect((await open(LINK, mode, 'Ada')).mode).toBe('own');
      expect(loadChoice('mode')).toBe('own');
    }
    expect(done).toEqual(Array(3).fill(`start ${LINK}`));
  });

  it('does not take anyone online only because of an invitation', async () => {
    expect(await open(INVITATION)).toMatchObject({ mode: null, isInvited: true });
    expect(done).toEqual([]);
    place.setState({ isInvited: false });
    expect(await open(INVITATION, 'own', 'Ada')).toMatchObject({ mode: null, isInvited: true });
    place.setState({ isInvited: false });
    expect(await open(INVITATION, 'shared', 'Ada')).toMatchObject({
      mode: 'shared',
      isInvited: false,
    });
  });
});

describe('a link while the page is open', () => {
  it('opens in the own worlds', async () => {
    await open('', 'own');
    await open(LINK);
    expect(done).toEqual(['start ', `follow ${LINK}`]);
  });

  it('brings the user back from the shared world', async () => {
    await open('', 'shared', 'Ada');
    done.length = 0;
    expect((await open(LINK, undefined, 'Ada')).mode).toBe('own');
    expect(done).toEqual([`start ${LINK}`]);
  });

  it('does nothing if it is none of ours', async () => {
    await open('', 'own');
    done.length = 0;
    expect((await open('#elsewhere')).mode).toBe('own');
    expect(done).toEqual([]);
  });
});

it('saves the own world before it goes to the shared one', async () => {
  await open('', 'own');
  done.length = 0;
  await enterShared('Ada');
  expect(done).toEqual(['close in own']);
  expect(place.getState()).toMatchObject({ mode: 'shared', name: 'Ada' });
  expect([loadChoice('mode'), loadChoice('name')]).toEqual(['shared', 'Ada']);
});

it('ends up where the user wanted to go last, also while the own world is still being saved', async () => {
  await open('', 'own');
  done.length = 0;
  let saved: () => void = () => undefined;
  vi.spyOn(library, 'close').mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        saved = resolve;
      }),
  );
  void enterShared('Ada');
  await settle();
  followAddress(LINK);
  await settle();
  saved();
  await settle();
  expect(place.getState().mode).toBe('own');
  expect(loadChoice('mode')).toBe('own');
  // The own world was closed in between, so it has to be a start.
  expect(done).toEqual([`start ${LINK}`]);
});
