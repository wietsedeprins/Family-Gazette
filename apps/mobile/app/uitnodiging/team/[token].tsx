import {
  describeProblem,
  organizationPageSchema,
  type StaffInvitationPreview,
  staffInvitationPreviewSchema,
  tenantSchema,
} from '@fgos/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text } from 'react-native';
import { Action } from '../../../components/action';
import { houseText } from '../../../components/house-screen';
import { InvitationScreen, otherAddress, unusable } from '../../../components/invitation-screen';
import { useSession } from '../../../lib/session';

export default function StaffInvitationScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { client, signedIn } = useSession();
  const [invitation, setInvitation] = useState<StaffInvitationPreview>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** Said yes, and is making an account or signing in. This screen stays open underneath. */
  const [answered, setAnswered] = useState(false);

  const load = useCallback(async () => {
    setProblem(undefined);
    const schema = staffInvitationPreviewSchema;
    const options = { method: 'POST', body: { token }, schema } as const;
    const result = await client.request('/invitations/preview', options);
    if (result.ok) setInvitation(result.data);
    else setProblem(describeProblem(result.status, { 400: unusable, 404: unusable }));
  }, [client, token]);
  useEffect(() => void load(), [load]);

  const accept = useCallback(async () => {
    setBusy(true);
    setProblem(undefined);
    const options = { method: 'POST', body: { token }, schema: tenantSchema } as const;
    const result = await client.request('/invitations/accept', options);
    if (result.ok) {
      const path = '/organizations?limit=100';
      const organizations = await client.request(path, { schema: organizationPageSchema });
      const own =
        organizations.ok &&
        organizations.data.items.find(({ tenantId }) => tenantId === result.data.id);
      router.replace('/families');
      if (own) {
        router.push({
          pathname: '/organisaties/[organizationId]',
          params: { organizationId: own.id },
        });
      }
    } else if (result.status === 409) {
      router.replace('/families');
    } else {
      const refused = invitation ? otherAddress(invitation.email) : unusable;
      setProblem(describeProblem(result.status, { 400: refused, 403: refused, 404: refused }));
    }
    setBusy(false);
  }, [client, invitation, token]);

  useEffect(() => {
    if (!signedIn || !answered) return;
    setAnswered(false);
    void accept();
  }, [accept, answered, signedIn]);

  const goOn = (pathname: '/account-maken' | '/inloggen') => {
    setAnswered(true);
    router.push({ pathname, params: { email: invitation?.email ?? '' } });
  };

  return (
    <InvitationScreen
      title="Kom je mee licht maken?"
      families={3}
      problem={problem}
      retry={!invitation && problem ? () => void load() : undefined}
      signOut={signedIn && problem ? () => void client.signOut() : undefined}
    >
      {invitation && (
        <>
          <Text style={houseText.dark}>
            <Text style={houseText.strong}>{invitation.inviterName}</Text> nodigt je uit om voor{' '}
            <Text style={houseText.strong}>{invitation.organizationName}</Text> te werken, in{' '}
            {invitation.siteNames.length > 0 ? invitation.siteNames.join(' en ') : 'alle huizen'}.
          </Text>
          <Action
            label="Ik kom erbij"
            tone="primary"
            busy={busy}
            onPress={() => (signedIn ? void accept() : goOn('/account-maken'))}
          />
          {!signedIn && (
            <Action label="Ik heb al een account" tone="link" onPress={() => goOn('/inloggen')} />
          )}
        </>
      )}
    </InvitationScreen>
  );
}
