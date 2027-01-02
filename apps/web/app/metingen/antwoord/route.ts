import { consentAnswerRequestSchema } from '@fgos/contracts';
import { cookies } from 'next/headers';
import { answerCookie, VISITOR_COOKIE, visitorCookie } from '../../../lib/session-cookies';
import { isFromOurPage, tell } from '../../../lib/visits-api';

/** Yes gives the visitor a random number. No takes it back, and what was counted with it goes. */
export async function POST(request: Request) {
  if (!isFromOurPage(request)) return new Response(null, { status: 403 });
  const check = consentAnswerRequestSchema.safeParse(await request.json().catch(() => undefined));
  if (!check.success) return new Response(null, { status: 400 });
  const { answer } = check.data;
  const jar = await cookies();
  const visitorId = jar.get(VISITOR_COOKIE)?.value;
  if (answer === 'yes') jar.set(visitorCookie(visitorId ?? crypto.randomUUID()));
  else {
    jar.delete(VISITOR_COOKIE);
    if (visitorId) await tell('/statistics/forget', { visitorId });
  }
  jar.set(answerCookie(answer));
  await tell('/statistics/consent', { answer });
  return new Response(null, { status: 204 });
}
