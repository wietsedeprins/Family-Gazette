import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type { AuthResponse, User } from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { recordAudit } from '../common/audit.js';
import { createToken, hashToken } from '../common/tokens.js';
import { DATABASE, ENV } from '../infrastructure.js';
import { AccessTokens } from './access-tokens.js';

const userFields = {
  id: true,
  email: true,
  displayName: true,
  preferredLocale: true,
  emailVerifiedAt: true,
  status: true,
} as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof userFields }>;

export function toUser(row: Omit<UserRow, 'status'>): User {
  const { id, email, displayName, preferredLocale: locale, emailVerifiedAt } = row;
  return { id, email, emailConfirmed: emailVerifiedAt !== null, displayName, locale };
}

/**
 * A phone can lose the answer to a refresh, and two browser tabs can refresh together. Within this
 * time a second use gets a token of its own; after it, the use counts as theft.
 */
const REUSE_LEEWAY_MS = 10_000;

const rejected = () => new UnauthorizedException('This session has ended. Sign in again.');

@Injectable()
export class SessionService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'REFRESH_TOKEN_TTL'>,
    @Inject(AccessTokens) private readonly accessTokens: AccessTokens,
  ) {}

  async open(user: User): Promise<AuthResponse> {
    const refreshToken = createToken();
    const session = await this.database.session.create({
      data: {
        userId: user.id,
        expiresAt: this.expiry(),
        refreshTokens: { create: { tokenHash: hashToken(refreshToken) } },
      },
    });
    return this.respond(session.id, refreshToken, user);
  }

  /** The user behind a live session, or nothing when it ended or the account is not active. */
  async findUser(sessionId: string): Promise<User | undefined> {
    const session = await this.database.session.findFirst({
      where: { id: sessionId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { user: { select: userFields } },
    });
    return session?.user.status === 'active' ? toUser(session.user) : undefined;
  }

  /** Swaps a refresh token for a new one. A late second use means theft, and ends the session. */
  async rotate(refreshToken: string): Promise<AuthResponse> {
    const tokenHash = hashToken(refreshToken);
    const token = await this.database.refreshToken.findUnique({
      where: { tokenHash },
      select: { id: true, sessionId: true },
    });
    const user = token && (await this.findUser(token.sessionId));
    if (!token || !user) throw rejected();

    const next = createToken();
    const rotated = await this.database.$transaction(async (tx) => {
      // The condition and the update are one statement, so a token has one first use.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: token.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      const retried =
        claimed.count === 0 &&
        (await tx.refreshToken.count({
          where: { id: token.id, usedAt: { gt: new Date(Date.now() - REUSE_LEEWAY_MS) } },
        })) === 1;
      if (claimed.count === 0 && !retried) {
        await tx.session.update({
          where: { id: token.sessionId },
          data: { revokedAt: new Date() },
        });
        await recordAudit(tx, {
          actorUserId: user.id,
          action: 'session.reuse_detected',
          resourceType: 'session',
          resourceId: token.sessionId,
        });
        return false;
      }
      await tx.session.update({
        where: { id: token.sessionId },
        data: {
          expiresAt: this.expiry(),
          refreshTokens: { create: { tokenHash: hashToken(next) } },
        },
      });
      return true;
    });
    if (!rotated) throw rejected();
    return this.respond(token.sessionId, next, user);
  }

  async revoke(sessionId: string): Promise<void> {
    await this.database.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private expiry(): Date {
    return new Date(Date.now() + this.env.REFRESH_TOKEN_TTL * 1_000);
  }

  private async respond(sessionId: string, refreshToken: string, user: User) {
    const accessToken = await this.accessTokens.sign(sessionId);
    return { accessToken, expiresIn: this.accessTokens.ttlSeconds, refreshToken, user };
  }
}
