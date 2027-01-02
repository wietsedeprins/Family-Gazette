import { dataDownloadSchema } from '@fgos/contracts';
import { NextResponse } from 'next/server';
import { callAsUser } from '../../../../../lib/family-api';

/** Leads to the file with somebody's own data. Its address never stands in a page. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const path = `/me/data-requests/${encodeURIComponent((await params).requestId)}/file`;
  const found = await callAsUser(path, dataDownloadSchema);
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
  return found.ok
    ? NextResponse.redirect(found.data.url, { status: 303, headers })
    : new NextResponse('Dit bestand is er niet (meer). Vraag je gegevens opnieuw.', {
        status: found.status ?? 502,
        headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
      });
}
