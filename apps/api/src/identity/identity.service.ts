import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
  User,
} from '@fgos/contracts';
import { isUniqueViolation, type PrismaClient } from '@fgos/database';
import { DATABASE } from '../infrastructure.js';
import { AccountMailService } from './account-mail.service.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { SessionService, toUser } from './session.service.js';

@Injectable()
export class IdentityService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AccountMailService) private readonly mails: AccountMailService,
  ) {}

  async register({ email, password, displayName, locale }: RegisterRequest): Promise<AuthResponse> {
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.database.user.create({
        data: { email, passwordHash, displayName, preferredLocale: locale },
      });
      const session = await this.sessions.open(toUser(user));
      this.mails.askToConfirm(user);
      return session;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('This e-mail address already has an account.');
      }
      throw error;
    }
  }

  /** One answer for an unknown address, a wrong password and a disabled account. */
  async login({ email, password }: LoginRequest): Promise<AuthResponse> {
    const user = await this.database.user.findUnique({ where: { email } });
    const matches = await verifyPassword(user?.passwordHash ?? null, password);
    if (!user || !matches || user.status !== 'active') {
      throw new UnauthorizedException('E-mail address or password is incorrect.');
    }
    return this.sessions.open(toUser(user));
  }

  async updateProfile(userId: string, changes: UpdateProfileRequest): Promise<User> {
    const user = await this.database.user.update({
      where: { id: userId },
      data: {
        ...(changes.displayName && { displayName: changes.displayName }),
        ...(changes.locale && { preferredLocale: changes.locale }),
        updatedAt: new Date(),
      },
    });
    return toUser(user);
  }
}
