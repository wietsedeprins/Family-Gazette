import {
  type DataOverview,
  dataOverviewSchema,
  familyPageSchema,
  type SupportVisit,
  supportVisitPageSchema,
} from '@fgos/contracts';
import { callAsUser, load } from './family-api';

export const loadOwnData = (): Promise<DataOverview> => load('/me/data', dataOverviewSchema);

export interface FamilyVisit extends SupportVisit {
  family: string;
}

/** Who looked along with any of the families of this person, the newest first. */
export async function loadVisits(): Promise<FamilyVisit[]> {
  const { items: families } = await load('/families?limit=100', familyPageSchema);
  const visits = await Promise.all(
    families.map(async ({ id, name }) => {
      const path = `/families/${encodeURIComponent(id)}/support-access?limit=10`;
      const found = await callAsUser(path, supportVisitPageSchema);
      // Somebody can leave a family between the two questions. An outage is no "nobody looked".
      if (!found.ok && found.status !== 403 && found.status !== 404) {
        throw new Error(`The API answered ${found.status ?? 'nothing'}`);
      }
      return found.ok ? found.data.items.map((visit) => ({ ...visit, family: name })) : [];
    }),
  );
  return visits.flat().sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
