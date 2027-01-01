'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Looks again until the worker is done: soon at first, then every 15 seconds. */
export function Waiting() {
  const router = useRouter();
  useEffect(() => {
    let pause = 1_000;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        if (!document.hidden) router.refresh();
        pause = Math.min(pause * 1.5, 15_000);
        next();
      }, pause);
    };
    next();
    return () => clearTimeout(timer);
  }, [router]);
  return null;
}
