import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasSitePermission, type SitePermission } from '@fgos/domain';
import { enterScope } from '../common/request-context.js';
import type { AuthenticatedRequest } from '../identity/auth.guard.js';
import {
  assertManages,
  forbidden,
  notFound,
  type OrganizationAccess,
  OrganizationAccessService,
  type ResidentAccess,
} from './organization-access.js';

type OrganizationRequest = AuthenticatedRequest & {
  organizationAccess?: OrganizationAccess;
  residentAccess?: ResidentAccess;
};

const NEED = Symbol('ORGANIZATION_NEED');

/** Opens an `:organizationId` route to its members, or only to those who manage all of it. */
export const RequireOrganization = (need: 'member' | 'manager') =>
  applyDecorators(SetMetadata(NEED, need), UseGuards(OrganizationGuard));

/** Opens a `:residentId` route to staff with this permission at the site of the resident. */
export const RequireResident = (permission: SitePermission) =>
  applyDecorators(SetMetadata(NEED, permission), UseGuards(ResidentGuard));

export const CurrentOrganization = createParamDecorator(
  (_data: unknown, context: ExecutionContext): OrganizationAccess => {
    const { organizationAccess } = context.switchToHttp().getRequest<OrganizationRequest>();
    if (!organizationAccess) throw notFound();
    return organizationAccess;
  },
);

export const CurrentResident = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ResidentAccess => {
    const { residentAccess } = context.switchToHttp().getRequest<OrganizationRequest>();
    if (!residentAccess) throw notFound();
    return residentAccess;
  },
);

@Injectable()
export class OrganizationGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(OrganizationAccessService) private readonly access: OrganizationAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<OrganizationRequest>();
    const { organizationId = '' } = request.params as { organizationId?: string };
    const access =
      request.identity &&
      (await this.access.forOrganization(request.identity.user.id, organizationId));
    // 404 for an outsider: a 403 would confirm that the organization exists.
    if (!access) throw notFound();
    if (this.reflector.get<string>(NEED, context.getHandler()) === 'manager') assertManages(access);
    request.organizationAccess = access;
    enterScope({ tenantId: access.tenantId });
    return true;
  }
}

@Injectable()
export class ResidentGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(OrganizationAccessService) private readonly access: OrganizationAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<OrganizationRequest>();
    const { residentId = '' } = request.params as { residentId?: string };
    const permission = this.reflector.get<SitePermission>(NEED, context.getHandler());
    const access =
      request.identity && (await this.access.forResident(request.identity.user.id, residentId));
    // The same 404 for a resident of another site, another organization and no one at all.
    if (!access) throw notFound();
    if (!hasSitePermission(access.siteRole, permission)) throw forbidden();
    request.residentAccess = access;
    enterScope({ tenantId: access.tenantId });
    return true;
  }
}
