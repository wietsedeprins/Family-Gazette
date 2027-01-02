import type { VisitEvent } from '@fgos/contracts';
import { cookies, headers } from 'next/headers';
import { after } from 'next/server';
import { z } from 'zod';
import { callApi } from './api';
import { VISITOR_COOKIE } from './session-cookies';

/**
 * Passes on what a visitor did, when that visitor said yes. Nobody waits for it, and nothing
 * goes wrong for a visitor when it is not counted.
 */
export async function countVisit(events: VisitEvent[]): Promise<void> {
  const visitorId = (await cookies()).get(VISITOR_COOKIE)?.value;
  if (!visitorId) return;
  await tell('/statistics/events', { visitorId, events });
}

export async function tell(path: string, body: unknown): Promise<void> {
  const forwardedFor = (await headers()).get('x-forwarded-for');
  after(() => callApi(path, { method: 'POST', body, forwardedFor, schema: z.undefined() }));
}

/** Another website could otherwise answer in the name of a visitor. */
export const isFromOurPage = (request: Request) =>
  ['same-origin', null].includes(request.headers.get('sec-fetch-site'));
