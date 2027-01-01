import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import { jwtVerify, SignJWT } from 'jose';
import { ENV } from '../infrastructure.js';

const ISSUER = 'family-gazette';
const AUDIENCE = 'family-gazette-api';

@Injectable()
export class AccessTokens {
  readonly ttlSeconds: number;
  private readonly secret: Uint8Array;

  constructor(@Inject(ENV) env: Pick<ApiEnv, 'JWT_ACCESS_SECRET' | 'ACCESS_TOKEN_TTL'>) {
    this.secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
    this.ttlSeconds = env.ACCESS_TOKEN_TTL;
  }

  /** Carries only the session id; who that is and what they may do comes from the database. */
  sign(sessionId: string): Promise<string> {
    return new SignJWT()
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setJti(sessionId)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.secret);
  }

  async readSessionId(token: string): Promise<string | undefined> {
    try {
      const { payload } = await jwtVerify(token, this.secret, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      return payload.jti;
    } catch {
      return undefined;
    }
  }
}
