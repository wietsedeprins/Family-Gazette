import {
  chatRoomPageSchema,
  describeProblem,
  type Family,
  type FamilyInvitation,
  familyInvitationPageSchema,
  type FamilyMember,
  familyMemberPageSchema,
  familySchema,
  type LinkedResident,
  linkedResidentPageSchema,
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
  linked: LinkedResident[];
  invitations: FamilyInvitation[];
  /** What others said across the street since the last visit. */
  unread: number;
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
    const seesAddresses = manages || family.data.role === 'editor';
    const [members, recipients, linked, invitations, rooms] = await Promise.all([
      client.request(`${path}/members?limit=100`, { schema: familyMemberPageSchema }),
      seesAddresses
        ? client.request(`${path}/recipients?limit=100`, { schema: recipientPageSchema })
        : nothing,
      seesAddresses
        ? client.request(`${path}/residents?limit=100`, { schema: linkedResidentPageSchema })
        : nothing,
      manages
        ? client.request(`${path}/invitations?limit=100`, { schema: familyInvitationPageSchema })
        : nothing,
      client.request(`${path}/chat/rooms`, { schema: chatRoomPageSchema }),
    ]);
    if (!members.ok) return refused(members);
    if (!recipients.ok) return refused(recipients);
    if (!linked.ok) return refused(linked);
    if (!invitations.ok) return refused(invitations);
    if (!rooms.ok) return refused(rooms);
    setProblem(undefined);
    setStreet({
      family: family.data,
      members: members.data.items,
      recipients: [...recipients.data.items],
      linked: [...linked.data.items],
      invitations: [...invitations.data.items],
      unread: rooms.data.items[0]?.unreadCount ?? 0,
    });
  }, [client, familyId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return { street, problem, load };
}
