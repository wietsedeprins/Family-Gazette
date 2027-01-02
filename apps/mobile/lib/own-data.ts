import {
  type DataOverview,
  dataOverviewSchema,
  familyPageSchema,
  type SupportVisit,
  supportVisitPageSchema,
} from '@fgos/contracts';
import type { ApiClient, ApiResult } from './api-client';

export interface FamilyVisit extends SupportVisit {
  family: string;
}
export interface OwnData {
  data: DataOverview;
  /** Who looked along with any of the families of this person, the newest first. */
  visits: FamilyVisit[];
}

export async function readOwnData(api: ApiClient): Promise<ApiResult<OwnData>> {
  const [data, families] = await Promise.all([
    api.request('/me/data', { schema: dataOverviewSchema }),
    api.request('/families?limit=100', { schema: familyPageSchema }),
  ]);
  if (!data.ok) return data;
  if (!families.ok) return families;
  const visits: FamilyVisit[] = [];
  const answers = await Promise.all(
    families.data.items.map(async ({ id, name }) => ({
      name,
      result: await api.request(`/families/${encodeURIComponent(id)}/support-access?limit=10`, {
        schema: supportVisitPageSchema,
      }),
    })),
  );
  for (const { name, result } of answers) {
    if (result.ok) visits.push(...result.data.items.map((visit) => ({ ...visit, family: name })));
    // Somebody can leave a family between the two questions. An outage is no "nobody looked".
    else if (result.status !== 403 && result.status !== 404) return result;
  }
  visits.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return { ok: true, data: { data: data.data, visits } };
}
