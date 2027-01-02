import { useEffect, useState, useSyncExternalStore } from 'react';

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => {
        media.removeEventListener('change', onChange);
      };
    },
    () => window.matchMedia(query).matches,
  );
}

export function usePageVisible(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      document.addEventListener('visibilitychange', onChange);
      return () => {
        document.removeEventListener('visibilitychange', onChange);
      };
    },
    () => !document.hidden,
  );
}

const SIGNS = ['pointermove', 'pointerdown', 'keydown'] as const;

/** Whether nobody has touched anything for some milliseconds. */
export function useIdle(pause: number): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const rest = () =>
      setTimeout(() => {
        setIdle(true);
      }, pause);
    let timer = rest();
    const wake = () => {
      clearTimeout(timer);
      setIdle(false);
      timer = rest();
    };
    for (const sign of SIGNS) window.addEventListener(sign, wake);
    return () => {
      clearTimeout(timer);
      for (const sign of SIGNS) window.removeEventListener(sign, wake);
    };
  }, [pause]);
  return idle;
}

/** The time in milliseconds since 1970, which is looked up again after each pause. */
export function useNow(pause: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, pause);
    return () => {
      clearInterval(timer);
    };
  }, [pause]);
  return now;
}
