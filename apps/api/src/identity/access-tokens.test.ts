import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { AccessTokens } from './access-tokens.js';

const create = (secret: string, ttl = 900) =>
  new AccessTokens({ JWT_ACCESS_SECRET: secret.repeat(32), ACCESS_TOKEN_TTL: ttl });

describe('AccessTokens', () => {
  it('reads back the session it signed', async () => {
    const tokens = create('a');
    expect(await tokens.readSessionId(await tokens.sign('session-1'))).toBe('session-1');
  });

  it('refuses another signature, an expired token and another audience', async () => {
    const tokens = create('a');
    const foreign = await new SignJWT({ jti: 'session-1' })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode('a'.repeat(32)));
    const refused = [await create('b').sign('session-1'), await create('a', -1).sign('x'), foreign];
    for (const token of refused) expect(await tokens.readSessionId(token)).toBeUndefined();
  });
});
