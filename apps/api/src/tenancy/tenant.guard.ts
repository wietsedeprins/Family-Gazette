import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission, type TenantPermission } from '@fgos/domain';
import { enterScope } from '../common/request-context.js';
import type { AuthenticatedRequest } from '../identity/auth.guard.js';
import { type Membership, MembershipService } from './membership.service.js';

type TenantRequest = AuthenticatedRequest & { membership?: Membership };

const PERMISSION = Symbol('PERMISSION');

/**
 * Opens a `:tenantId` route to members whose role has this permission. The id in the URL only
 * selects one of the caller's own memberships; the handler works with that membership.
 */
export const RequireTenant = (permission: TenantPermission) =>
  applyDecorators(SetMetadata(PERMISSION, permission), UseGuards(TenantGuard));

export const CurrentMembership = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Membership => {
    const { membership } = context.switchToHttp().getRequest<TenantRequest>();
    if (!membership) throw new NotFoundException('Not found.');
    return membership;
  },
);

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(MembershipService) private readonly memberships: MembershipService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.get<TenantPermission>(PERMISSION, context.getHandler());
    const request = context.switchToHttp().getRequest<TenantRequest>();
    const { tenantId } = request.params as { tenantId?: string };
    const membership =
      tenantId && request.identity
        ? await this.memberships.find(request.identity.user.id, tenantId)
        : undefined;
    // 404 for an outsider: a 403 would confirm that the account exists.
    if (!membership) throw new NotFoundException('Not found.');
    if (!hasPermission(membership.role, permission)) {
      throw new ForbiddenException('Your role does not allow this.');
    }
    request.membership = membership;
    enterScope({ tenantId: membership.tenantId });
    return true;
  }
}
