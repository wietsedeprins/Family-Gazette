import {
  type DigitalEdition,
  digitalEditionSchema,
  type Edition,
  editionPreviewSchema,
  isPublished,
  linkedResidentPageSchema,
  linkedResidentSchema,
  recipientPageSchema,
  recipientSchema,
} from '@fgos/contracts';
import type { ApiClient, ApiResult } from './api-client';

const part = encodeURIComponent;

/** Whom a gazette is for: someone in the street, or someone who lives in a care home. */
export interface Receiver {
  id: string;
  displayName: string;
  locale: string;
}

const toReceiver = ({ id, displayName, locale }: Receiver): Receiver => ({
  id,
  displayName,
  locale,
});

export async function readReceivers(
  api: ApiClient,
  familyId: string,
): Promise<ApiResult<Receiver[]>> {
  const family = `/families/${part(familyId)}`;
  const [recipients, residents] = await Promise.all([
    api.request(`${family}/recipients?limit=100`, { schema: recipientPageSchema }),
    api.request(`${family}/residents?limit=100`, { schema: linkedResidentPageSchema }),
  ]);
  if (!recipients.ok) return recipients;
  if (!residents.ok) return residents;
  return { ok: true, data: [...recipients.data.items, ...residents.data.items].map(toReceiver) };
}

export async function readReceiver(
  api: ApiClient,
  familyId: string,
  id: string,
): Promise<ApiResult<Receiver>> {
  const own = await api.request(`/recipients/${part(id)}`, { schema: recipientSchema });
  if (own.ok) return { ok: true, data: toReceiver(own.data) };
  if (own.status !== 403 && own.status !== 404) return own;
  const path = `/families/${part(familyId)}/residents/${part(id)}`;
  const resident = await api.request(path, { schema: linkedResidentSchema });
  return resident.ok ? { ok: true, data: toReceiver(resident.data) } : resident;
}

export interface Sheets {
  /** The PDF, at an address that works for a short while. */
  url: string;
  /** `canArrange` is there in a proof, for a page that can hang in another way too. */
  pages: { number: number; url: string; canArrange?: boolean }[];
  /** The same words without the pages, for who reads them larger. A proof has none yet. */
  articles: DigitalEdition['articles'];
}

/** The pages as the family may see them: what was approved, or the proof. */
export async function readPages(
  api: ApiClient,
  edition: Pick<Edition, 'id' | 'status' | 'pageCount'>,
): Promise<Sheets | undefined> {
  if (edition.pageCount === null) return undefined;
  const path = `/editions/${part(edition.id)}`;
  if (isPublished(edition)) {
    const found = await api.request(`${path}/digital`, { schema: digitalEditionSchema });
    if (!found.ok) return undefined;
    const { url, pages, articles } = found.data;
    return { url, pages, articles };
  }
  const found = await api.request(`${path}/preview`, { schema: editionPreviewSchema });
  return found.ok ? { url: found.data.url, pages: found.data.pages, articles: [] } : undefined;
}
