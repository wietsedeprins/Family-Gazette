import { Body, Controller, Get, HttpCode, Inject, Ip, Patch, Post } from '@nestjs/common';
import {
  type AuthResponse,
  type ConfirmEmailRequest,
  confirmEmailRequestSchema,
  type LoginRequest,
  loginRequestSchema,
  type NewPasswordRequest,
  newPasswordRequestSchema,
  type PasswordResetRequest,
  passwordResetRequestSchema,
  type RefreshRequest,
  refreshRequestSchema,
  type RegisterRequest,
  registerRequestSchema,
  type UpdateProfileRequest,
  updateProfileRequestSchema,
  type User,
} from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AccountMailService } from './account-mail.service.js';
import { CurrentIdentity, type Identity, Public } from './auth.guard.js';
import { IdentityService } from './identity.service.js';
import { SessionService } from './session.service.js';

// A family or care home shares one address, so the limits per address are wider than per account.
const limits = {
  register: { name: 'register', max: 20, windowSeconds: 3_600 },
  loginAddress: { name: 'login-address', max: 60, windowSeconds: 900 },
  loginAccount: { name: 'login-account', max: 10, windowSeconds: 900 },
  refresh: { name: 'refresh', max: 120, windowSeconds: 900 },
  resetAddress: { name: 'reset-address', max: 20, windowSeconds: 3_600 },
  // Counted for the account alone: nobody wants a mailbox full of these, wherever they are asked.
  resetAccount: { name: 'reset-account', max: 5, windowSeconds: 3_600 },
  mailedToken: { name: 'mailed-token', max: 60, windowSeconds: 900 },
  confirmation: { name: 'confirm-email', max: 5, windowSeconds: 3_600 },
};

@Controller()
export class IdentityController {
  constructor(
    @Inject(IdentityService) private readonly identities: IdentityService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AccountMailService) private readonly mails: AccountMailService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
  ) {}

  @Public()
  @Post('auth/register')
  async register(
    @Ip() ip: string,
    @Body(new ZodPipe(registerRequestSchema)) body: RegisterRequest,
  ): Promise<AuthResponse> {
    await this.rateLimiter.consume(limits.register, ip);
    return this.identities.register(body);
  }

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async login(
    @Ip() ip: string,
    @Body(new ZodPipe(loginRequestSchema)) body: LoginRequest,
  ): Promise<AuthResponse> {
    await this.rateLimiter.consume(limits.loginAddress, ip);
    // Counted per address and account: a stranger elsewhere cannot lock someone out.
    await this.rateLimiter.consume(limits.loginAccount, `${ip} ${body.email.toLowerCase()}`);
    return this.identities.login(body);
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(
    @Ip() ip: string,
    @Body(new ZodPipe(refreshRequestSchema)) body: RefreshRequest,
  ): Promise<AuthResponse> {
    await this.rateLimiter.consume(limits.refresh, ip);
    return this.sessions.rotate(body.refreshToken);
  }

  @Public()
  @Post('auth/password-reset')
  @HttpCode(202)
  async askForNewPassword(
    @Ip() ip: string,
    @Body(new ZodPipe(passwordResetRequestSchema)) { email }: PasswordResetRequest,
  ): Promise<void> {
    await this.rateLimiter.consume(limits.resetAddress, ip);
    await this.rateLimiter.consume(limits.resetAccount, email.toLowerCase());
    this.mails.askForNewPassword(email);
  }

  @Public()
  @Post('auth/password-reset/confirm')
  @HttpCode(204)
  async setNewPassword(
    @Ip() ip: string,
    @Body(new ZodPipe(newPasswordRequestSchema)) body: NewPasswordRequest,
  ): Promise<void> {
    await this.rateLimiter.consume(limits.mailedToken, ip);
    await this.mails.setNewPassword(body);
  }

  /** Open to everybody, because people read their mail on another device. */
  @Public()
  @Post('auth/email-confirmation')
  @HttpCode(204)
  async confirmEmail(
    @Ip() ip: string,
    @Body(new ZodPipe(confirmEmailRequestSchema)) { token }: ConfirmEmailRequest,
  ): Promise<void> {
    await this.rateLimiter.consume(limits.mailedToken, ip);
    await this.mails.confirm(token);
  }

  @Post('me/email-confirmation')
  @HttpCode(202)
  async askToConfirm(@CurrentIdentity() { user }: Identity): Promise<void> {
    if (user.emailConfirmed) return;
    await this.rateLimiter.consume(limits.confirmation, user.id);
    this.mails.askToConfirm(user);
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(@CurrentIdentity() { sessionId }: Identity): Promise<void> {
    await this.sessions.revoke(sessionId);
  }

  @Get('me')
  me(@CurrentIdentity() { user }: Identity): User {
    return user;
  }

  @Patch('me')
  updateMe(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(updateProfileRequestSchema)) body: UpdateProfileRequest,
  ): Promise<User> {
    return this.identities.updateProfile(user.id, body);
  }
}
