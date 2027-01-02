import { visitEventsRequestSchema } from '@fgos/contracts';
import { countVisit, isFromOurPage } from '../../lib/visits-api';

const bodySchema = visitEventsRequestSchema.pick({ events: true });
const MOST_BYTES = 8_000;

/** What the page counted. The number of the visitor is in a cookie that the page cannot read. */
export async function POST(request: Request) {
  if (!isFromOurPage(request)) return new Response(null, { status: 403 });
  const text = await request.text();
  if (text.length > MOST_BYTES) return new Response(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const check = bodySchema.safeParse(body);
  if (!check.success) return new Response(null, { status: 400 });
  await countVisit(check.data.events);
  return new Response(null, { status: 204 });
}
