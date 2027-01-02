import type {
  AdminEdition,
  AdminFamily,
  AdminPerson,
  AdminSubscription,
  SupportAccess,
  SupportVisit,
} from '@fgos/contracts';
import type { Prisma } from '@fgos/database';
import { isSupportActive } from '@fgos/domain';

/** `l•••@voorbeeld.be`: enough to recognise an address, too little to use it. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return at < 1 ? '•••' : `${[...email][0]}•••${email.slice(at)}`;
}

const day = (date: Date) => date.toISOString().slice(0, 10);

/** A family has at most one of these. */
export const currentSubscription = {
  where: { status: { in: ['trialing', 'active', 'past_due'] } },
  orderBy: { createdAt: 'desc' },
  take: 1,
} satisfies Prisma.Family$subscriptionsArgs;

export const editionFields = {
  id: true,
  familyId: true,
  publicationType: true,
  periodStart: true,
  periodEnd: true,
  version: true,
  status: true,
  failure: true,
  createdAt: true,
  families: { select: { name: true } },
} satisfies Prisma.EditionSelect;
type EditionRow = Prisma.EditionGetPayload<{ select: typeof editionFields }>;

// The database's check constraints guarantee the unions below.
export const toAdminEdition = ({ families, ...row }: EditionRow): AdminEdition => ({
  ...row,
  familyName: families.name,
  publicationType: row.publicationType as AdminEdition['publicationType'],
  periodStart: day(row.periodStart),
  periodEnd: day(row.periodEnd),
  createdAt: row.createdAt.toISOString(),
});

export const subscriptionFields = {
  id: true,
  familyId: true,
  planCode: true,
  status: true,
  billingInterval: true,
  periodAmountMinor: true,
  currency: true,
  currentPeriodEnd: true,
  cancelAtPeriodEnd: true,
  createdAt: true,
  families: { select: { name: true } },
} satisfies Prisma.SubscriptionSelect;
type SubscriptionRow = Prisma.SubscriptionGetPayload<{ select: typeof subscriptionFields }>;

export const toAdminSubscription = (row: SubscriptionRow): AdminSubscription => ({
  id: row.id,
  familyId: row.familyId,
  familyName: row.families?.name ?? null,
  planCode: row.planCode,
  status: row.status,
  interval: row.billingInterval as AdminSubscription['interval'],
  amountMinor: row.periodAmountMinor,
  currency: row.currency,
  currentPeriodEnd: row.currentPeriodEnd.toISOString(),
  cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  createdAt: row.createdAt.toISOString(),
});

export const familyFields = {
  id: true,
  name: true,
  status: true,
  createdAt: true,
  tenants: { select: { name: true } },
  subscriptions: { ...currentSubscription, select: { planCode: true } },
  _count: {
    select: {
      familyMembers: { where: { status: 'active' } },
      recipients: { where: { status: { not: 'archived' } } },
    },
  },
} satisfies Prisma.FamilySelect;
type FamilyRow = Prisma.FamilyGetPayload<{ select: typeof familyFields }>;

export const toAdminFamily = (row: FamilyRow): AdminFamily => ({
  id: row.id,
  name: row.name,
  accountName: row.tenants.name,
  status: row.status as AdminFamily['status'],
  members: row._count.familyMembers,
  recipients: row._count.recipients,
  planCode: row.subscriptions[0]?.planCode ?? null,
  createdAt: row.createdAt.toISOString(),
});

export const personFields = {
  id: true,
  displayName: true,
  email: true,
  status: true,
  createdAt: true,
  dataRequests: {
    where: { kind: 'deletion', status: 'scheduled' },
    select: { scheduledFor: true },
  },
  _count: { select: { familyMembers: { where: { status: 'active' } } } },
} satisfies Prisma.UserSelect;
type PersonRow = Prisma.UserGetPayload<{ select: typeof personFields }>;

export const toAdminPerson = (row: PersonRow): AdminPerson => ({
  id: row.id,
  displayName: row.displayName,
  email: maskEmail(row.email),
  status: row.status as AdminPerson['status'],
  families: row._count.familyMembers,
  createdAt: row.createdAt.toISOString(),
  deletionScheduledFor: row.dataRequests[0]?.scheduledFor?.toISOString() ?? null,
});

export const supportFields = {
  id: true,
  familyId: true,
  tenantId: true,
  operatorId: true,
  reason: true,
  createdAt: true,
  expiresAt: true,
  endedAt: true,
  operator: { select: { displayName: true } },
  families: { select: { name: true } },
} satisfies Prisma.SupportAccessSelect;
export type SupportRow = Prisma.SupportAccessGetPayload<{ select: typeof supportFields }>;

/** What a family sees of it. */
export const toSupportVisit = (
  row: Omit<SupportRow, 'families' | 'tenantId' | 'familyId' | 'operatorId'>,
): SupportVisit => ({
  id: row.id,
  operatorName: row.operator.displayName,
  reason: row.reason,
  startedAt: row.createdAt.toISOString(),
  endsAt: (row.endedAt ?? row.expiresAt).toISOString(),
  active: isSupportActive(row),
});

export const toSupportAccess = (operatorId: string, row: SupportRow): SupportAccess => ({
  ...toSupportVisit(row),
  familyId: row.familyId,
  familyName: row.families.name,
  mine: row.operatorId === operatorId,
});
