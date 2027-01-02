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

/** Remembers what someone wanted to do before we asked who they are, for just as long. */
export const WISH_COOKIE = 'fg_wish';
export const wishCookie = (
  wish: { kind: 'geven' | 'herroepen' } | { kind: 'uitpakken'; code: string },
) => ({
  ...options,
  name: WISH_COOKIE,
  value: 'code' in wish ? `${wish.kind}/${wish.code}` : wish.kind,
  maxAge: 60 * 60,
});

/** What somebody answered to the question about counting, for the page to read. */
export const ANSWER_COOKIE = 'fg_cookies';
/** A random number, only after a yes. Scripts in the page cannot read it. */
export const VISITOR_COOKIE = 'fg_visitor';
/** After half a year we ask again. */
const ANSWER_MAX_AGE = 180 * 24 * 60 * 60;
export const answerCookie = (answer: 'yes' | 'no') => ({
  ...options,
  httpOnly: false,
  name: ANSWER_COOKIE,
  value: answer,
  maxAge: ANSWER_MAX_AGE,
});
export const visitorCookie = (visitorId: string) => ({
  ...options,
  name: VISITOR_COOKIE,
  value: visitorId,
  maxAge: ANSWER_MAX_AGE,
});
