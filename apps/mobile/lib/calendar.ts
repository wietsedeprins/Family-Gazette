import {
  type Birthday,
  birthdayPageSchema,
  closingSchema,
  type Family,
  type FamilyClosing,
  familySchema,
  type User,
  userSchema,
} from '@fgos/contracts';
import type { ApiClient, ApiResult } from './api-client';

/** All birthdays of a family. It keeps at most 200, so this takes two rounds at most. */
export async function readBirthdays(
  client: Pick<ApiClient, 'request'>,
  familyId: string,
): Promise<ApiResult<Birthday[]>> {
  const all: Birthday[] = [];
  let from = '';
  for (;;) {
    const path = `/families/${encodeURIComponent(familyId)}/birthdays?limit=100${from}`;
    const result = await client.request(path, { schema: birthdayPageSchema });
    if (!result.ok) return result;
    all.push(...result.data.items);
    if (!result.data.nextCursor) return { ok: true, data: all };
    from = `&cursor=${encodeURIComponent(result.data.nextCursor)}`;
  }
}

export interface Calendar {
  family: Family;
  birthdays: Birthday[];
  closing: FamilyClosing;
  user: User;
}

export async function readCalendar(
  client: Pick<ApiClient, 'request'>,
  familyId: string,
): Promise<ApiResult<Calendar>> {
  const path = `/families/${encodeURIComponent(familyId)}`;
  const [family, birthdays, closing, user] = await Promise.all([
    client.request(path, { schema: familySchema }),
    readBirthdays(client, familyId),
    client.request(`${path}/closing`, { schema: closingSchema }),
    client.request('/me', { schema: userSchema }),
  ]);
  if (!family.ok) return family;
  if (!birthdays.ok) return birthdays;
  if (!closing.ok) return closing;
  if (!user.ok) return user;
  return {
    ok: true,
    data: {
      family: family.data,
      birthdays: birthdays.data,
      closing: closing.data,
      user: user.data,
    },
  };
}
