import {
  type AdminFamily,
  adminAccountPageSchema,
  adminEditionPageSchema,
  adminFamilyPageSchema,
  type AdminOverview,
  adminOverviewSchema,
  adminPersonPageSchema,
  type AdminRow,
  adminSubscriptionPageSchema,
  auditLogPageSchema,
  describeAccount,
  describeAdminEdition,
  describeAdminFamily,
  describeAdminSubscription,
  describeLog,
  describePerson,
  type SupportAccessPage,
  supportAccessPageSchema,
  type SupportFamily,
  supportFamilySchema,
} from '@fgos/contracts';
import { notFound } from 'next/navigation';
import { callAsUser, load } from './family-api';

const part = encodeURIComponent;

export const loadAdminOverview = (): Promise<AdminOverview> =>
  load('/admin/overview', adminOverviewSchema);

export interface AdminListRow extends AdminRow {
  id: string;
  /** The family that can be looked at together with its people. */
  familyId?: string | null;
}
export interface AdminListPage {
  items: AdminListRow[];
  nextCursor: string | null;
}
export interface AdminListQuery {
  q?: string | undefined;
  status?: string | undefined;
  cursor?: string | undefined;
  limit?: number;
}

const ask = (path: string, query: object) => {
  const entries = Object.entries({ limit: 25, ...query }).filter(([, value]) => value);
  return `${path}?${new URLSearchParams(entries.map(([name, value]) => [name, String(value)]))}`;
};

export const adminLists = {
  async mensen(query: AdminListQuery): Promise<AdminListPage> {
    const page = await load(ask('/admin/users', query), adminPersonPageSchema);
    return { ...page, items: page.items.map((item) => ({ id: item.id, ...describePerson(item) })) };
  },
  async families(query: AdminListQuery): Promise<AdminListPage> {
    const page = await load(ask('/admin/families', query), adminFamilyPageSchema);
    const items = page.items.map((item) => ({
      id: item.id,
      familyId: item.id,
      ...describeAdminFamily(item),
    }));
    return { ...page, items };
  },
  async accounts(query: AdminListQuery): Promise<AdminListPage> {
    const page = await load(ask('/admin/tenants', query), adminAccountPageSchema);
    return {
      ...page,
      items: page.items.map((item) => ({ id: item.id, ...describeAccount(item) })),
    };
  },
  async kranten(query: AdminListQuery): Promise<AdminListPage> {
    const page = await load(ask('/admin/editions', query), adminEditionPageSchema);
    const items = page.items.map((item) => ({
      id: item.id,
      familyId: item.familyId,
      ...describeAdminEdition(item),
    }));
    return { ...page, items };
  },
  async abonnementen(query: AdminListQuery): Promise<AdminListPage> {
    const page = await load(ask('/admin/subscriptions', query), adminSubscriptionPageSchema);
    const items = page.items.map((item) => ({
      id: item.id,
      familyId: item.familyId,
      ...describeAdminSubscription(item),
    }));
    return { ...page, items };
  },
  /** Searched by what happened, such as `support` or `support.started`. */
  async logboek({ q, cursor }: AdminListQuery): Promise<AdminListPage> {
    const path = ask('/admin/audit-logs', { action: q?.toLowerCase(), cursor });
    const page = await callAsUser(path, auditLogPageSchema);
    // Words that no action can have find nothing.
    if (!page.ok && page.status === 400) return { items: [], nextCursor: null };
    const { items, nextCursor } = page.ok ? page.data : await load(path, auditLogPageSchema);
    return { nextCursor, items: items.map((item) => ({ id: item.id, ...describeLog(item) })) };
  },
};
export type AdminList = keyof typeof adminLists;
export const isAdminList = (name: string): name is AdminList => Object.hasOwn(adminLists, name);

export async function loadAdminFamily(familyId: string): Promise<AdminFamily> {
  const { items } = await load(ask('/admin/families', { q: familyId }), adminFamilyPageSchema);
  const family = items.find(({ id }) => id === familyId);
  return family ?? notFound();
}

export const loadSupport = (cursor?: string): Promise<SupportAccessPage> =>
  load(ask('/admin/support-access', { cursor }), supportAccessPageSchema);

/** Undefined when the time is over, so that the page can say so. */
export async function loadSupportFamily(id: string): Promise<SupportFamily | undefined> {
  const path = `/admin/support-access/${part(id)}/family`;
  const result = await callAsUser(path, supportFamilySchema);
  if (!result.ok && result.status === 403) return undefined;
  return result.ok ? result.data : load(path, supportFamilySchema);
}
