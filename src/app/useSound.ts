import { useEffect, useRef, useState } from 'react';
import { Player, type SoundStatus } from '../sound/player.ts';
import type { Stage } from '../view/stage.ts';
import { loadChoice, saveChoice } from './stored.ts';

const DEFAULT_VOLUME = 60;

function loadVolume(): number {
  const volume = Number(loadChoice('volume') ?? DEFAULT_VOLUME);
  return volume >= 0 && volume <= 100 ? volume : DEFAULT_VOLUME;
}

export interface Sound {
  status: SoundStatus;
  /** In percent. */
  volume: number;
  toggle: () => void;
  setVolume: (volume: number) => void;
}

/**
 * The sounds of a world. They are off until the user wants them, also after a reload: only how loud
 * they are is remembered.
 */
export function useSound(stage: Stage | null, active: boolean): Sound {
  const [status, setStatus] = useState<SoundStatus>('off');
  const [volume, setVolume] = useState(loadVolume);
  const player = useRef<Player>(null);
  useEffect(() => {
    const created = new Player(setStatus);
    player.current = created;
    return () => {
      created.dispose();
    };
  }, []);
  useEffect(() => {
    player.current?.setVolume(volume);
    saveChoice('volume', String(volume));
  }, [volume]);
  useEffect(() => {
    player.current?.listenTo(() => stage?.lookAround() ?? null);
  }, [stage]);
  useEffect(() => {
    player.current?.setActive(active);
  }, [active]);
  return {
    status,
    volume,
    toggle: () => {
      // Not in an effect: browsers only allow it right after a click.
      if (status === 'on') player.current?.turnOff();
      else if (status === 'off') player.current?.turnOn();
    },
    setVolume,
  };
}
