import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PrismaClient } from '@fgos/database';
import { canRunProduction, type TenantRole } from '@fgos/domain';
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

/** Opens a route to the people of the company. To everybody else it does not exist. */
@Injectable()
export class PlatformGuard implements CanActivate {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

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
    // The database's check constraint guarantees this union.
    if (!memberships.some(({ role }) => canRunProduction(role as TenantRole, 'platform'))) {
      throw new NotFoundException('Not found.');
    }
    return true;
  }
}
