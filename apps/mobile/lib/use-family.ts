import {
  describeProblem,
  type Family,
  type FamilyInvitation,
  familyInvitationPageSchema,
  type FamilyMember,
  familyMemberPageSchema,
  familySchema,
  type Recipient,
  recipientPageSchema,
} from '@fgos/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { ApiResult } from './api-client';
import { useSession } from './session';

export interface Street {
  family: Family;
  members: FamilyMember[];
  recipients: Recipient[];
  invitations: FamilyInvitation[];
}

const nothing = { ok: true, data: { items: [], nextCursor: null } } as const;

/** Everything on the street of one family, as far as the role allows. Reloads on every visit. */
export function useFamily(familyId: string) {
  const { client } = useSession();
  const [street, setStreet] = useState<Street>();
  const [problem, setProblem] = useState<string>();

  const load = useCallback(async () => {
    const path = `/families/${encodeURIComponent(familyId)}`;
    const refused = ({ status }: Extract<ApiResult<unknown>, { ok: false }>) =>
      setProblem(describeProblem(status));

    const family = await client.request(path, { schema: familySchema });
    if (!family.ok) return refused(family);
    const manages = family.data.role === 'family_admin';
    const [members, recipients, invitations] = await Promise.all([
      client.request(`${path}/members?limit=100`, { schema: familyMemberPageSchema }),
      manages || family.data.role === 'editor'
        ? client.request(`${path}/recipients?limit=100`, { schema: recipientPageSchema })
        : nothing,
      manages
        ? client.request(`${path}/invitations?limit=100`, { schema: familyInvitationPageSchema })
        : nothing,
    ]);
    if (!members.ok) return refused(members);
    if (!recipients.ok) return refused(recipients);
    if (!invitations.ok) return refused(invitations);
    setProblem(undefined);
    setStreet({
      family: family.data,
      members: members.data.items,
      recipients: [...recipients.data.items],
      invitations: [...invitations.data.items],
    });
  }, [client, familyId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return { street, problem, load };
}
