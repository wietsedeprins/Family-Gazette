import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits, so a fast hash is enough to store it safely. */
export function createToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
