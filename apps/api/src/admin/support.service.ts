import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import {
  addressSchema,
  type PageQuery,
  type StartSupportRequest,
  type SupportAccess,
  type SupportAccessPage,
  type SupportFamily,
  type SupportVisitPage,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { isSupportActive } from '@fgos/domain';
import { type EmailProvider, letter } from '@fgos/integrations';
import { recordAudit } from '../common/audit.js';
import { type FamilyAccess, lockFamily } from '../families/family-member.service.js';
import { DATABASE, EMAIL, ENV } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import {
  currentSubscription,
  editionFields,
  subscriptionFields,
  supportFields,
  type SupportRow,
  toAdminEdition,
  toAdminSubscription,
  toSupportAccess,
  toSupportVisit,
} from './admin.view.js';

const newest = { orderBy: { createdAt: 'desc' as const }, take: 24 };
const newestFirst = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];

/** Looking along with a family: for a while, for a reason, and never unseen. */
@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(EMAIL) private readonly email: EmailProvider,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'APP_URL'>,
  ) {}

  async start(
    operatorId: string,
    { familyId, reason, minutes }: StartSupportRequest,
  ): Promise<SupportAccess> {
    const row = await this.database.$transaction(async (tx) => {
      await lockFamily(tx, familyId);
      const family = await tx.family.findUnique({
        where: { id: familyId },
        select: { tenantId: true },
      });
      if (!family) throw new NotFoundException('Not found.');
      const now = new Date();
      const open = await tx.supportAccess.count({
        where: { familyId, operatorId, endedAt: null, expiresAt: { gt: now } },
      });
      if (open > 0) throw new ConflictException('You are looking along with this family already.');
      const created = await tx.supportAccess.create({
        data: {
          tenantId: family.tenantId,
          familyId,
          operatorId,
          reason,
          createdAt: now,
          expiresAt: new Date(now.getTime() + minutes * 60_000),
        },
        select: supportFields,
      });
      await this.audit(tx, created, 'support.started', { minutes: String(minutes) });
      return created;
    });
    await this.tellFamily(row);
    return toSupportAccess(operatorId, row);
  }

  async list(operatorId: string, query: PageQuery): Promise<SupportAccessPage> {
    const rows = await this.find({}, query);
    return toPage(rows, query.limit, (row) => toSupportAccess(operatorId, row));
  }

  async visits({ familyId }: FamilyAccess, query: PageQuery): Promise<SupportVisitPage> {
    return toPage(await this.find({ familyId }, query), query.limit, toSupportVisit);
  }

  /** Any operator can close a door that was left open. */
  async end(operatorId: string, id: string): Promise<SupportAccess> {
    return this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM support_access WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.supportAccess.findUnique({ where: { id }, select: supportFields });
      if (!row) throw new NotFoundException('Not found.');
      if (!isSupportActive(row)) return toSupportAccess(operatorId, row);
      const ended = await tx.supportAccess.update({
        where: { id },
        data: { endedAt: new Date() },
        select: supportFields,
      });
      await this.audit(tx, { ...ended, operatorId }, 'support.ended');
      return toSupportAccess(operatorId, ended);
    });
  }

  /** Every look is a line in the log. Without the line there is no answer. */
  async family(operatorId: string, id: string): Promise<SupportFamily> {
    const row = await this.database.supportAccess.findUnique({
      where: { id },
      select: supportFields,
    });
    if (row?.operatorId !== operatorId) throw new NotFoundException('Not found.');
    if (!isSupportActive(row)) throw new ForbiddenException('This access has ended.');
    await this.audit(this.database, row, 'support.viewed');
    const { familyId, tenantId } = row;
    const family = await this.database.family.findUniqueOrThrow({
      where: { id: familyId },
      select: {
        status: true,
        tenants: {
          select: {
            name: true,
            tenantMemberships: {
              where: { status: 'active' },
              select: { userId: true, role: true },
            },
          },
        },
        familyMembers: {
          where: { status: 'active' },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            userId: true,
            role: true,
            users: { select: { displayName: true, email: true } },
          },
        },
        recipients: { orderBy: { displayName: 'asc' } },
        editions: { ...newest, select: editionFields },
        subscriptions: { ...currentSubscription, select: subscriptionFields },
        payments: newest,
      },
    });
    const printOrders = await this.database.printOrder.findMany({
      where: { editions: { familyId, tenantId } },
      ...newest,
      include: { recipients: { select: { displayName: true } } },
    });
    const accountRoles = new Map(
      family.tenants.tenantMemberships.map(({ userId, role }) => [userId, role]),
    );
    const subscription = family.subscriptions[0];
    // The database's check constraints guarantee the unions below.
    return {
      access: toSupportAccess(operatorId, row),
      accountName: family.tenants.name,
      status: family.status as SupportFamily['status'],
      members: family.familyMembers.map(({ users, userId, ...member }) => ({
        id: member.id,
        displayName: users.displayName,
        email: users.email,
        role: member.role as SupportFamily['members'][number]['role'],
        accountRole: (accountRoles.get(userId) ??
          null) as SupportFamily['members'][number]['accountRole'],
      })),
      recipients: family.recipients.map((recipient) => ({
        id: recipient.id,
        displayName: recipient.displayName,
        address: addressOf(recipient),
        deliveryMode: recipient.deliveryMode as SupportFamily['recipients'][number]['deliveryMode'],
        status: recipient.status as SupportFamily['recipients'][number]['status'],
      })),
      editions: family.editions.map(toAdminEdition),
      printOrders: printOrders.map((order) => ({
        id: order.id,
        number: order.number,
        recipientName: order.recipients.displayName,
        copies: order.copies,
        status: order.status,
        failure: order.failure,
        createdAt: order.createdAt.toISOString(),
      })),
      subscription: subscription ? toAdminSubscription(subscription) : null,
      payments: family.payments.map((payment) => ({
        id: payment.id,
        purpose: payment.purpose,
        planName: payment.planName,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        status: payment.status,
        createdAt: payment.createdAt.toISOString(),
      })),
    };
  }

  private async find(
    where: Prisma.SupportAccessWhereInput,
    { cursor, limit }: PageQuery,
  ): Promise<SupportRow[]> {
    const last = cursor
      ? await this.database.supportAccess.findFirst({
          where: { ...where, id: cursor },
          select: { id: true, createdAt: true },
        })
      : undefined;
    if (last === null) throw new BadRequestException('Invalid value for: cursor');
    return this.database.supportAccess.findMany({
      where: {
        ...where,
        ...(last && {
          OR: [
            { createdAt: { lt: last.createdAt } },
            { createdAt: last.createdAt, id: { lt: last.id } },
          ],
        }),
      },
      orderBy: newestFirst,
      take: limit + 1,
      select: supportFields,
    });
  }

  /** Who decides for the family hears it at once. The access exists also when no mail goes out: the
   * family sees it on the page about its data. */
  private async tellFamily({ id, familyId, tenantId, reason, operator, ...row }: SupportRow) {
    const people = await this.database.user.findMany({
      where: {
        status: 'active',
        OR: [
          { familyMembers: { some: { familyId, role: 'family_admin', status: 'active' } } },
          { tenantMemberships: { some: { tenantId, role: 'owner', status: 'active' } } },
        ],
      },
      select: { email: true },
    });
    const until = new Intl.DateTimeFormat('nl-BE', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: 'Europe/Brussels',
    }).format(row.expiresAt);
    const results = await Promise.allSettled(
      people.map(({ email }) =>
        this.email.send(
          letter({
            to: email,
            subject: `${operator.displayName} van Family Gazette kijkt even mee bij ${row.families.name}`,
            heading: 'Iemand leent jullie sleutel',
            intro: `${operator.displayName} van Family Gazette kijkt mee bij ${row.families.name}, tot ${until}. De reden: “${reason}”`,
            action: 'Bekijk wie meekeek',
            link: `${this.env.APP_URL.replace(/\/$/, '')}/gegevens`,
            closing:
              'Te zien zijn de leden, de adressen, de kranten die gemaakt zijn, de bestellingen en de betalingen. Jullie berichten, foto’s en chat blijven dicht.',
          }),
        ),
      ),
    );
    const failed = results.filter(({ status }) => status === 'rejected').length;
    if (failed > 0) this.logger.warn(`Support access ${id}: ${failed} mails were not sent`);
  }

  private audit(
    tx: Prisma.TransactionClient,
    { id, tenantId, operatorId, familyId }: SupportRow,
    action: 'support.started' | 'support.viewed' | 'support.ended',
    metadata: Record<string, string> = {},
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: operatorId,
      action,
      resourceType: 'support_access',
      resourceId: id,
      metadata: { familyId, ...metadata },
    });
  }
}

function addressOf(
  row: Prisma.RecipientGetPayload<object>,
): SupportFamily['recipients'][number]['address'] {
  const address = addressSchema.safeParse({
    line1: row.addressLine1,
    line2: row.addressLine2 ?? '',
    postalCode: row.postalCode,
    city: row.city,
    region: row.region ?? '',
    countryCode: row.countryCode,
  });
  return address.success ? { name: row.postalName ?? row.displayName, ...address.data } : null;
}
