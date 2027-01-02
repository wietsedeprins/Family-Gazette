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
import { type FamilyPermission, hasFamilyPermission } from '@fgos/domain';
import { enterScope } from '../common/request-context.js';
import type { AuthenticatedRequest } from '../identity/auth.guard.js';
import {
  type FamilyAccess,
  FamilyMemberService,
  type FamilyTarget,
} from './family-member.service.js';

type FamilyRequest = AuthenticatedRequest & { familyAccess?: FamilyAccess };

const PERMISSION = Symbol('FAMILY_PERMISSION');

/**
 * Opens a route with one of the ids of `FamilyTarget` to members of that family whose role has this
 * permission. Handlers work with the access found here, never with the id from the request.
 */
export const RequireFamily = (permission: FamilyPermission) =>
  applyDecorators(SetMetadata(PERMISSION, permission), UseGuards(FamilyGuard));

export const CurrentFamily = createParamDecorator(
  (_data: unknown, context: ExecutionContext): FamilyAccess => {
    const { familyAccess } = context.switchToHttp().getRequest<FamilyRequest>();
    if (!familyAccess) throw new NotFoundException('Not found.');
    return familyAccess;
  },
);

@Injectable()
export class FamilyGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(FamilyMemberService) private readonly members: FamilyMemberService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.get<FamilyPermission>(PERMISSION, context.getHandler());
    const request = context.switchToHttp().getRequest<FamilyRequest>();
    const access =
      request.identity &&
      (await this.members.findAccess(
        request.identity.user.id,
        request.params as Partial<Record<FamilyTarget, string>>,
      ));
    // 404 for an outsider: a 403 would confirm that the family exists.
    if (!access) throw new NotFoundException('Not found.');
    if (!hasFamilyPermission(access.role, permission)) {
      throw new ForbiddenException('Your role does not allow this.');
    }
    request.familyAccess = access;
    enterScope(access);
    return true;
  }
}
