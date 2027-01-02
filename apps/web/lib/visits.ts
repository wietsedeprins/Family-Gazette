import { pageOfPath, sourceOf, type VisitEvent } from '@fgos/contracts';

/** In the browser: what somebody answered, and after a yes what they look at. */
export type Answer = 'yes' | 'no' | 'none';

const listeners = new Set<() => void>();
export function onAnswer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function readAnswer(): Answer {
  const value = /(?:^|; )fg_cookies=(yes|no)/.exec(document.cookie)?.[1];
  return value === 'yes' || value === 'no' ? value : 'none';
}

/** Whether the answer was kept. */
export async function giveAnswer(answer: 'yes' | 'no'): Promise<boolean> {
  const response = await fetch('/metingen/antwoord', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ answer }),
  }).catch(() => undefined);
  for (const listener of listeners) listener();
  return response?.ok ?? false;
}

const MOST_ERRORS = 5;
/** The largest part of a page is nearly always there by then. */
const SETTLED_MS = 5_000;

/** Counts pages until `stop`. Only the first page has a time, because others need no loading. */
export function startCounting(): { visit: (path: string) => void; stop: () => void } {
  let path = '';
  let loadMs: number | undefined;
  let errors = 0;
  /** The first page waits here until its time is known. */
  let waiting: Extract<VisitEvent, { kind: 'page' }> | undefined;
  let isFirst = true;

  const send = (event: VisitEvent) =>
    navigator.sendBeacon(
      '/metingen',
      new Blob([JSON.stringify({ events: [event] })], { type: 'application/json' }),
    );
  const flush = () => {
    if (!waiting) return;
    const time = loadMs === undefined ? {} : { loadMs: Math.min(60_000, Math.round(loadMs)) };
    send({ ...waiting, ...time });
    waiting = undefined;
  };
  const broke = () => {
    const page = pageOfPath(path);
    if (page && errors < MOST_ERRORS) send({ kind: 'error', page });
    errors += 1;
  };

  const canMeasure = PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint');
  const observer = new PerformanceObserver((list) => {
    loadMs = list.getEntries().at(-1)?.startTime ?? loadMs;
  });
  if (canMeasure) observer.observe({ type: 'largest-contentful-paint', buffered: true });
  const timer = setTimeout(flush, SETTLED_MS);
  addEventListener('pagehide', flush);
  addEventListener('error', broke);
  addEventListener('unhandledrejection', broke);

  return {
    visit(next) {
      if (next === path) return;
      flush();
      path = next;
      const page = pageOfPath(next);
      const source = isFirst ? sourceOf(next, document.referrer, location.hostname) : undefined;
      if (page && isFirst) waiting = { kind: 'page', page, ...(source && { source }) };
      else if (page) send({ kind: 'page', page });
      isFirst = false;
    },
    stop() {
      clearTimeout(timer);
      observer.disconnect();
      removeEventListener('pagehide', flush);
      removeEventListener('error', broke);
      removeEventListener('unhandledrejection', broke);
    },
  };
}
