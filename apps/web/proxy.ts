import { authResponseSchema } from '@fgos/contracts';
import { type NextRequest, NextResponse } from 'next/server';
import { callApi } from './lib/api';
import { ACCESS_COOKIE, REFRESH_COOKIE, sessionCookies, wishCookie } from './lib/session-cookies';

export const config = {
  matcher: [
    '/beheer/:path*',
    '/betaling/:path*',
    '/cadeau/:path*',
    '/cadeaus/:path*',
    '/drukkerij/:path*',
    '/families/:path*',
    '/gegevens/:path*',
    '/herroepen/:path*',
    '/organisaties/:path*',
    '/uitnodiging/:path*',
  ],
};

/** Whoever opens an invitation or a present may still have no account. A form on paper needs none. */
const isOpen = (path: string) => /^\/(uitnodiging|cadeau|herroepen\/formulier)(\/|$)/.test(path);

/** Renews an expired session before the page renders; a page itself cannot set cookies. */
export async function proxy(request: NextRequest) {
  if (request.cookies.has(ACCESS_COOKIE)) return NextResponse.next();

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return toLogin(request);

  const result = await callApi('/auth/refresh', {
    method: 'POST',
    body: { refreshToken },
    forwardedFor: request.headers.get('x-forwarded-for'),
    schema: authResponseSchema,
  });
  // Only a refusal ends the session. During an outage the page shows that something is wrong.
  if (!result.ok) return result.status === 401 ? toLogin(request) : NextResponse.next();

  const cookies = sessionCookies(result.data);
  for (const { name, value } of cookies) request.cookies.set(name, value);
  const response = NextResponse.next({ request: { headers: request.headers } });
  for (const cookie of cookies) response.cookies.set(cookie);
  return response;
}

function toLogin(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const response = isOpen(pathname)
    ? NextResponse.next()
    : NextResponse.redirect(new URL('/inloggen', request.url), 303);
  response.cookies.delete(REFRESH_COOKIE);
  // So that they come back here, and the page to sign in says what to do when that fails.
  if (pathname === '/herroepen') response.cookies.set(wishCookie({ kind: 'herroepen' }));
  return response;
}
