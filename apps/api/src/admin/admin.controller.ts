import { Controller, Get, Inject, Query } from '@nestjs/common';
import {
  type AdminAccountPage,
  type AdminEditionPage,
  type AdminFamilyPage,
  type AdminOverview,
  type AdminPersonPage,
  type AdminQuery,
  adminQuerySchema,
  type AdminSubscriptionPage,
  type AuditLogPage,
  type AuditLogQuery,
  auditLogQuerySchema,
} from '@fgos/contracts';
import { RequirePlatformAdmin } from '../common/platform.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AdminListService } from './admin-list.service.js';
import { AdminOverviewService } from './admin-overview.service.js';

const query = new ZodPipe(adminQuerySchema);

/** Who and how many, never what a family wrote. Details of one family need support access. */
@Controller('admin')
@RequirePlatformAdmin()
export class AdminController {
  constructor(
    @Inject(AdminOverviewService) private readonly overviews: AdminOverviewService,
    @Inject(AdminListService) private readonly lists: AdminListService,
  ) {}

  @Get('overview')
  overview(): Promise<AdminOverview> {
    return this.overviews.get();
  }

  @Get('users')
  people(@Query(query) filter: AdminQuery): Promise<AdminPersonPage> {
    return this.lists.people(filter);
  }

  @Get('tenants')
  accounts(@Query(query) filter: AdminQuery): Promise<AdminAccountPage> {
    return this.lists.accounts(filter);
  }

  @Get('families')
  families(@Query(query) filter: AdminQuery): Promise<AdminFamilyPage> {
    return this.lists.families(filter);
  }

  @Get('editions')
  editions(@Query(query) filter: AdminQuery): Promise<AdminEditionPage> {
    return this.lists.editions(filter);
  }

  @Get('subscriptions')
  subscriptions(@Query(query) filter: AdminQuery): Promise<AdminSubscriptionPage> {
    return this.lists.subscriptions(filter);
  }

  @Get('audit-logs')
  auditLogs(@Query(new ZodPipe(auditLogQuerySchema)) filter: AuditLogQuery): Promise<AuditLogPage> {
    return this.lists.auditLogs(filter);
  }
}
