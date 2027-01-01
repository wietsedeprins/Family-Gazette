import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits, so a fast hash is enough to store it safely. */
export function createToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

const INVITATION_VALID_FOR_MS = 7 * 24 * 60 * 60 * 1_000;

export function invitationExpiry(): Date {
  return new Date(Date.now() + INVITATION_VALID_FOR_MS);
}
