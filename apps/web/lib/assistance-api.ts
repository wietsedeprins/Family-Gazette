import {
  type AssistanceSettings,
  assistanceSettingsSchema,
  type LatestLayoutRun,
  latestLayoutRunSchema,
  type Message,
  messageSchema,
  type TranslationOverview,
  translationOverviewSchema,
} from '@fgos/contracts';
import { callAsUser, load } from './family-api';

const part = encodeURIComponent;

export const loadAssistance = (familyId: string): Promise<AssistanceSettings> =>
  load(`/families/${part(familyId)}/assistance`, assistanceSettingsSchema);

export function loadTranslations(
  familyId: string,
  locale: string,
  cursor?: string,
): Promise<TranslationOverview> {
  const query = new URLSearchParams({ locale, limit: '8', ...(cursor && { cursor }) });
  return load(`/families/${part(familyId)}/translations?${query}`, translationOverviewSchema);
}

export const loadLayout = (familyId: string, recipientId: string): Promise<LatestLayoutRun> =>
  load(
    `/families/${part(familyId)}/layout-suggestions?recipientId=${part(recipientId)}`,
    latestLayoutRunSchema,
  );

/** Messages that suggestions are about. One that was taken away since is left out. */
export async function loadMentioned(ids: readonly string[]): Promise<Map<string, Message>> {
  const results = await Promise.all(
    [...new Set(ids)].map((id) => callAsUser(`/messages/${part(id)}`, messageSchema)),
  );
  return new Map(results.flatMap((result) => (result.ok ? [[result.data.id, result.data]] : [])));
}
