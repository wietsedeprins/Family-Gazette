import {
  type Edition,
  type EditionDetail,
  editionDetailSchema,
  type EditionPage,
  editionPageSchema,
  editionPageArrangementsSchema,
  editionPreviewSchema,
  digitalEditionSchema,
  isPublished,
  linkedResidentPageSchema,
  linkedResidentSchema,
  recipientPageSchema,
  recipientSchema,
} from '@fgos/contracts';
import { notFound } from 'next/navigation';
import { callAsUser, load } from './family-api';

const part = encodeURIComponent;

/** Whom a gazette is for: someone in the street, or someone who lives in a care home. */
export interface Receiver {
  id: string;
  displayName: string;
  locale: string;
  resident: boolean;
}

export async function loadReceivers(familyId: string): Promise<Receiver[]> {
  const base = `/families/${part(familyId)}`;
  const [recipients, residents] = await Promise.all([
    load(`${base}/recipients?limit=100`, recipientPageSchema),
    load(`${base}/residents?limit=100`, linkedResidentPageSchema),
  ]);
  return [
    ...recipients.items.map((one) => ({ ...one, resident: false })),
    ...residents.items.map((one) => ({ ...one, resident: true })),
  ].map(({ id, displayName, locale, resident }) => ({ id, displayName, locale, resident }));
}

export async function loadReceiver(familyId: string, id: string): Promise<Receiver> {
  const own = await callAsUser(`/recipients/${part(id)}`, recipientSchema);
  if (own.ok && own.data.familyId === familyId) {
    const { displayName, locale } = own.data;
    return { id, displayName, locale, resident: false };
  }
  const path = `/families/${part(familyId)}/residents/${part(id)}`;
  const { displayName, locale } = await load(path, linkedResidentSchema);
  return { id, displayName, locale, resident: true };
}

export function loadEditions(
  familyId: string,
  { recipientId, cursor }: { recipientId?: string | undefined; cursor?: string | undefined },
): Promise<EditionPage> {
  const query = new URLSearchParams({
    limit: '8',
    ...(recipientId && { recipientId }),
    ...(cursor && { cursor }),
  });
  return load(`/families/${part(familyId)}/editions?${query}`, editionPageSchema);
}

/** Nothing for one that was replaced by a newer version, or that belongs to another family. */
export async function findEdition(
  familyId: string,
  id: string,
): Promise<EditionDetail | undefined> {
  const found = await callAsUser(`/editions/${part(id)}`, editionDetailSchema);
  if (!found.ok && found.status !== 404 && found.status !== 400) notFound();
  if (!found.ok || found.data.familyId !== familyId || found.data.status === 'cancelled') {
    return undefined;
  }
  return found.data;
}

/** The pages as the family may see them: what was approved, or the proof. */
export async function loadPages(edition: Pick<Edition, 'id' | 'status' | 'pageCount'>) {
  if (edition.pageCount === null) return undefined;
  const path = `/editions/${part(edition.id)}`;
  if (isPublished(edition)) {
    const found = await callAsUser(`${path}/digital`, digitalEditionSchema);
    return found.ok ? found.data : undefined;
  }
  const found = await callAsUser(`${path}/preview`, editionPreviewSchema);
  return found.ok ? { ...found.data, articles: [] } : undefined;
}

/** Nothing for a page that hangs in one way only, or while the pages are being made. */
export async function findArrangements(id: string, page: number) {
  const path = `/editions/${part(id)}/pages/${page}/arrangements`;
  const found = await callAsUser(path, editionPageArrangementsSchema);
  return found.ok ? found.data : undefined;
}

export async function loadProof(id: string) {
  const found = await callAsUser(`/editions/${part(id)}/preview`, editionPreviewSchema);
  return found.ok ? found.data.pages : [];
}
