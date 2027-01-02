import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PrismaClient } from '@fgos/database';
import { canAdministerPlatform, canRunProduction, type TenantRole } from '@fgos/domain';
import type { AuthenticatedRequest } from '../identity/auth.guard.js';
import { DATABASE } from '../infrastructure.js';

/** The id of the person who works for the company itself. */
export const Operator = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const { identity } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!identity) throw new NotFoundException('Not found.');
    return identity.user.id;
  },
);

const ADMIN = Symbol('PLATFORM_ADMIN');

/** Opens a controller to who works at the board: the printing house and who runs the platform. */
export const RequireProduction = () => UseGuards(PlatformGuard);

/** Opens a controller to who runs the platform, so not to the printing house. */
export const RequirePlatformAdmin = () =>
  applyDecorators(SetMetadata(ADMIN, true), UseGuards(PlatformGuard));

/** To everybody else these routes do not exist. */
@Injectable()
export class PlatformGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DATABASE) private readonly database: PrismaClient,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { identity } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const memberships = identity
      ? await this.database.tenantMembership.findMany({
          where: {
            userId: identity.user.id,
            status: 'active',
            tenants: { tenantType: 'platform', status: 'active' },
          },
          select: { role: true },
        })
      : [];
    const allowed = this.reflector.get<boolean | undefined>(ADMIN, context.getClass())
      ? canAdministerPlatform
      : canRunProduction;
    // The database's check constraint guarantees this union.
    if (!memberships.some(({ role }) => allowed(role as TenantRole, 'platform'))) {
      throw new NotFoundException('Not found.');
    }
    return true;
  }
}
