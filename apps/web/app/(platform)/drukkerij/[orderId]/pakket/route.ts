import { printPackageSchema } from '@fgos/contracts';
import { NextResponse } from 'next/server';
import { callAsUser } from '../../../../../lib/family-api';

/** Leads to the files of one order. As with a gazette, their address never stands in a page. */
export async function GET(_request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const path = `/admin/print-orders/${encodeURIComponent((await params).orderId)}/package`;
  const found = await callAsUser(path, printPackageSchema);
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
  return found.ok
    ? NextResponse.redirect(found.data.url, { status: 303, headers })
    : new NextResponse('Dit drukpakket is er niet (meer).', {
        status: found.status ?? 502,
        headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
      });
}
