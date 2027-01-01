import { Body, Controller, Get, HttpCode, Inject, Ip, Patch, Post } from '@nestjs/common';
import {
  type AuthResponse,
  type LoginRequest,
  loginRequestSchema,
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
import { CurrentIdentity, type Identity, Public } from './auth.guard.js';
import { IdentityService } from './identity.service.js';
import { SessionService } from './session.service.js';

// A family or care home shares one address, so the limits per address are wider than per account.
const limits = {
  register: { name: 'register', max: 20, windowSeconds: 3_600 },
  loginAddress: { name: 'login-address', max: 60, windowSeconds: 900 },
  loginAccount: { name: 'login-account', max: 10, windowSeconds: 900 },
  refresh: { name: 'refresh', max: 120, windowSeconds: 900 },
};

@Controller()
export class IdentityController {
  constructor(
    @Inject(IdentityService) private readonly identities: IdentityService,
    @Inject(SessionService) private readonly sessions: SessionService,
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
