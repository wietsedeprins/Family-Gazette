import {
  describeProblem,
  familySchema,
  type InvitationPreview,
  invitationPreviewSchema,
  ownFamilyRoleDescriptions,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { Action } from '../../components/action';
import { StreetScreen } from '../../components/street-screen';
import { useSession } from '../../lib/session';

const unusable =
  'Deze uitnodiging is al gebruikt, ingetrokken of ouder dan 7 dagen. Vraag een nieuwe aan wie je uitnodigde.';
const otherAddress = (email: string) =>
  `Deze uitnodiging is voor ${email}. Log uit en ga verder met dat adres.`;

export default function InvitationScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { client, signedIn } = useSession();
  const [invitation, setInvitation] = useState<InvitationPreview>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** Said yes, and is making an account or signing in. This screen stays open underneath. */
  const [answered, setAnswered] = useState(false);

  const load = useCallback(async () => {
    setProblem(undefined);
    const options = { method: 'POST', body: { token }, schema: invitationPreviewSchema } as const;
    const result = await client.request('/family-invitations/preview', options);
    if (result.ok) setInvitation(result.data);
    else setProblem(describeProblem(result.status, { 400: unusable, 404: unusable }));
  }, [client, token]);
  useEffect(() => void load(), [load]);

  const accept = useCallback(async () => {
    setBusy(true);
    setProblem(undefined);
    const options = { method: 'POST', body: { token }, schema: familySchema } as const;
    const result = await client.request('/family-invitations/accept', options);
    setBusy(false);
    if (result.ok) {
      router.replace('/families');
      router.push({ pathname: '/families/[familyId]', params: { familyId: result.data.id } });
    } else if (result.status === 409) {
      router.replace('/families');
    } else {
      const refused = invitation ? otherAddress(invitation.email) : unusable;
      setProblem(describeProblem(result.status, { 400: refused, 404: refused }));
    }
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
    <StreetScreen title="Kom je in onze straat schrijven?" houses={[0, 1, 2]} below="night">
      {!invitation && !problem && <ActivityIndicator color={colors.paper} size="large" />}
      {invitation && (
        <Text style={styles.text}>
          <Text style={styles.strong}>{invitation.inviterName}</Text> nodigt je uit bij{' '}
          <Text style={styles.strong}>{invitation.familyName}</Text>.{' '}
          {ownFamilyRoleDescriptions[invitation.role]}.
        </Text>
      )}
      {problem && (
        <Text accessibilityRole="alert" style={[styles.text, styles.strong]}>
          {problem}
        </Text>
      )}
      {invitation ? (
        <Action
          label={invitation.role === 'reader' ? 'Ik lees mee' : 'Ik schrijf mee'}
          tone="primary"
          busy={busy}
          onPress={() => (signedIn ? void accept() : goOn('/account-maken'))}
        />
      ) : (
        problem && <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
      )}
      {invitation && !signedIn && (
        <Action label="Ik heb al een account" tone="linkOnDark" onPress={() => goOn('/inloggen')} />
      )}
      {signedIn && problem && (
        <Action label="Uitloggen" tone="linkOnDark" onPress={() => void client.signOut()} />
      )}
    </StreetScreen>
  );
}

const styles = StyleSheet.create({
  text: {
    color: colors.paper,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 20,
    lineHeight: 29,
  },
  strong: { fontFamily: 'NunitoSans_800ExtraBold' },
});
