import { digitalEditionSchema, editionPreviewSchema } from '@fgos/contracts';
import { NextResponse } from 'next/server';
import { callAsUser } from '../../../../../../../lib/family-api';

/**
 * Leads to the file. Its real address works for a short while only, so it is asked for at the
 * moment that someone opens it, and it never stands in a page.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ editionId: string }> },
) {
  const path = `/editions/${encodeURIComponent((await params).editionId)}`;
  const digital = await callAsUser(`${path}/digital`, digitalEditionSchema);
  const file =
    !digital.ok && digital.status === 409
      ? await callAsUser(`${path}/preview`, editionPreviewSchema)
      : digital;
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
  return file.ok
    ? NextResponse.redirect(file.data.url, { status: 303, headers })
    : new NextResponse('Dit bestand is er niet (meer).', {
        status: file.status ?? 502,
        headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
      });
}
