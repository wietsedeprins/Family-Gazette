import { chatChangesSchema, chatHistorySchema } from '@fgos/contracts';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { callApi } from '../../../../../../lib/api';
import { ACCESS_COOKIE } from '../../../../../../lib/session-cookies';

/**
 * What an open chat asks for: `after` for the changes, `cursor` for older messages. Reading goes
 * through here and not through a server action, because those wait for each other.
 */
export async function GET(
  { nextUrl: { searchParams } }: NextRequest,
  { params }: { params: Promise<{ roomId: string }> },
) {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const path = `/chat/rooms/${encodeURIComponent((await params).roomId)}`;
  const after = searchParams.get('after');
  const cursor = searchParams.get('cursor');
  const result =
    after !== null
      ? await callApi(`${path}/changes?${new URLSearchParams({ after, limit: '100' })}`, {
          accessToken,
          schema: chatChangesSchema,
        })
      : await callApi(`${path}/messages?${new URLSearchParams({ cursor: cursor ?? '' })}`, {
          accessToken,
          schema: chatHistorySchema,
        });
  const headers = { 'Cache-Control': 'private, no-store' };
  return result.ok
    ? Response.json(result.data, { headers })
    : new Response(null, { status: result.status ?? 502, headers });
}
