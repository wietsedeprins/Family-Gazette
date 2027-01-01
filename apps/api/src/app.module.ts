import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { RateLimiter } from './common/rate-limiter.js';
import { HealthController } from './health/health.controller.js';
import { HealthService } from './health/health.service.js';
import { AccessTokens } from './identity/access-tokens.js';
import { AuthGuard } from './identity/auth.guard.js';
import { IdentityController } from './identity/identity.controller.js';
import { IdentityService } from './identity/identity.service.js';
import { SessionService } from './identity/session.service.js';
import { InfrastructureModule } from './infrastructure.js';
import { InvitationService } from './tenancy/invitation.service.js';
import { MembershipService } from './tenancy/membership.service.js';
import { TenancyController } from './tenancy/tenancy.controller.js';
import { TenantService } from './tenancy/tenant.service.js';

@Module({
  providers: [RateLimiter],
  exports: [RateLimiter],
})
class CommonModule {}

@Module({
  imports: [CommonModule],
  controllers: [IdentityController],
  providers: [
    AccessTokens,
    SessionService,
    IdentityService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
class IdentityModule {}

@Module({
  imports: [CommonModule],
  controllers: [TenancyController],
  providers: [MembershipService, TenantService, InvitationService],
})
class TenancyModule {}

@Module({
  imports: [InfrastructureModule, IdentityModule, TenancyModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
