import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';

/** Loads again until the worker is done: soon at first, then every 15 seconds. */
export function useWaiting(waiting: boolean, load: () => Promise<void>) {
  const focused = useIsFocused();
  useEffect(() => {
    if (!waiting || !focused) return;
    let pause = 1_000;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const next = () => {
      timer = setTimeout(() => {
        pause = Math.min(pause * 1.5, 15_000);
        void load().then(() => {
          if (!stopped) next();
        });
      }, pause);
    };
    next();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waiting, focused, load]);
}
