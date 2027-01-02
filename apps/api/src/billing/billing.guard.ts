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
import { enterScope } from '../common/request-context.js';
import type { AuthenticatedRequest } from '../identity/auth.guard.js';
import { type BillingAccess, BillingAccessService } from './billing-access.service.js';

type BillingRequest = AuthenticatedRequest & { billingAccess?: BillingAccess };

const LEVEL = Symbol('BILLING_LEVEL');

/**
 * Opens a `:familyId` route about money. `read` is for everybody in the family, `manage` for the
 * owner and admins of the account that the family belongs to.
 */
export const RequireBilling = (level: 'read' | 'manage') =>
  applyDecorators(SetMetadata(LEVEL, level), UseGuards(BillingGuard));

export const CurrentBilling = createParamDecorator(
  (_data: unknown, context: ExecutionContext): BillingAccess => {
    const { billingAccess } = context.switchToHttp().getRequest<BillingRequest>();
    if (!billingAccess) throw new NotFoundException('Not found.');
    return billingAccess;
  },
);

@Injectable()
export class BillingGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(BillingAccessService) private readonly access: BillingAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const level = this.reflector.get<'read' | 'manage'>(LEVEL, context.getHandler());
    const request = context.switchToHttp().getRequest<BillingRequest>();
    const { familyId } = request.params as { familyId?: string };
    const access =
      familyId && request.identity
        ? await this.access.find(request.identity.user.id, familyId)
        : undefined;
    // 404 for an outsider: a 403 would confirm that the family exists.
    if (!access) throw new NotFoundException('Not found.');
    if (level === 'manage' && !access.canManage) {
      throw new ForbiddenException('Only who manages the account can do this.');
    }
    request.billingAccess = access;
    enterScope(access);
    return true;
  }
}
