import type { AuthResponse } from '@fgos/contracts';
import type { Invitation } from './invitations';

export const ACCESS_COOKIE = 'fg_access';
export const REFRESH_COOKIE = 'fg_refresh';

const options = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
} as const;

/** The API decides when a session really ends; this only says how long the browser keeps it. */
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60;

/** The access cookie disappears just before its token expires, which is the cue to refresh. */
export function sessionCookies({ accessToken, expiresIn, refreshToken }: AuthResponse) {
  return [
    { ...options, name: ACCESS_COOKIE, value: accessToken, maxAge: Math.max(expiresIn - 30, 1) },
    { ...options, name: REFRESH_COOKIE, value: refreshToken, maxAge: REFRESH_MAX_AGE },
  ];
}

/** Remembers the invitation while someone makes an account or logs in. */
export const INVITATION_COOKIE = 'fg_invitation';
export const invitationCookie = ({ kind, token }: Invitation) => ({
  ...options,
  name: INVITATION_COOKIE,
  value: `${kind}/${token}`,
  maxAge: 60 * 60,
});

/** Remembers the present that someone wants to give or unpack, for just as long. */
export const WISH_COOKIE = 'fg_wish';
export const wishCookie = (wish: { kind: 'geven' } | { kind: 'uitpakken'; code: string }) => ({
  ...options,
  name: WISH_COOKIE,
  value: wish.kind === 'geven' ? wish.kind : `${wish.kind}/${wish.code}`,
  maxAge: 60 * 60,
});
