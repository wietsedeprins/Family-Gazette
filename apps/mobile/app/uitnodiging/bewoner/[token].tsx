import {
  alreadyLinked,
  describeProblem,
  type Family,
  familyPageSchema,
  linkedResidentSchema,
  type LinkInvitationPreview,
  linkInvitationPreviewSchema,
  userSchema,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Action } from '../../../components/action';
import { confirmStop, houseText } from '../../../components/house-screen';
import { InvitationScreen, otherAddress, unusable } from '../../../components/invitation-screen';
import { useSession } from '../../../lib/session';

/** A family decides whether it writes to a resident, and whether the house may print. */
export default function ResidentInvitationScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { client, signedIn } = useSession();
  const [invitation, setInvitation] = useState<LinkInvitationPreview>();
  /** The families this person can speak for; unknown until someone is signed in. */
  const [families, setFamilies] = useState<Family[]>();
  const [familyId, setFamilyId] = useState<string>();
  const [agrees, setAgrees] = useState(false);
  const [mayPrint, setMayPrint] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const schema = linkInvitationPreviewSchema;
    const options = { method: 'POST', body: { token }, schema } as const;
    const result = await client.request('/link-invitations/preview', options);
    if (!result.ok) {
      return setProblem(describeProblem(result.status, { 400: unusable, 404: unusable }));
    }
    setInvitation(result.data);
    setProblem(undefined);
    if (!signedIn) return setFamilies(undefined);
    const [me, own] = await Promise.all([
      client.request('/me', { schema: userSchema }),
      client.request('/families?limit=100', { schema: familyPageSchema }),
    ]);
    if (!me.ok) return setProblem(describeProblem(me.status));
    if (!own.ok) return setProblem(describeProblem(own.status));
    if (me.data.email.toLowerCase() !== result.data.email.toLowerCase()) {
      setFamilies(undefined);
      return setProblem(otherAddress(result.data.email));
    }
    const managed = own.data.items.filter(({ role }) => role === 'family_admin');
    setFamilies(managed);
    setFamilyId((chosen) => chosen ?? managed[0]?.id);
  }, [client, signedIn, token]);
  // Also after making an account or a family, which happens on top of this screen.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const accept = async () => {
    if (!agrees) return setProblem('Vink aan dat jullie willen meedoen.');
    if (!familyId) return;
    setBusy(true);
    setProblem(undefined);
    const result = await client.request('/link-invitations/accept', {
      method: 'POST',
      body: { token, familyId, organizationMayPrint: mayPrint },
      schema: linkedResidentSchema,
    });
    setBusy(false);
    if (!result.ok) {
      return setProblem(describeProblem(result.status, { 404: unusable, 409: alreadyLinked }));
    }
    router.replace('/families');
    router.push({ pathname: '/families/[familyId]', params: { familyId } });
    router.push({
      pathname: '/families/[familyId]/bewoner',
      params: { familyId, residentId: result.data.id },
    });
  };

  const decline = async () => {
    const options = { method: 'POST', body: { token }, schema: z.undefined() } as const;
    const result = await client.request('/link-invitations/decline', options);
    if (result.ok) setDeclined(true);
    else setProblem(describeProblem(result.status, { 404: unusable }));
  };

  if (declined) {
    return (
      <InvitationScreen title="Bedankt voor je antwoord">
        <Text style={houseText.dark}>
          We laten het huis weten dat jullie liever niet meedoen. Er is niets gekoppeld.
        </Text>
        <Action label="Sluiten" tone="primary" onPress={() => router.replace('/')} />
      </InvitationScreen>
    );
  }

  const { residentName = '', organizationName = '' } = invitation ?? {};
  const chosen = families?.find(({ id }) => id === familyId);
  const signIn = (pathname: '/account-maken' | '/inloggen') =>
    router.push({ pathname, params: { email: invitation?.email ?? '' } });

  return (
    <InvitationScreen
      title={invitation ? `Achter dit raam woont ${residentName}` : 'Je bent uitgenodigd'}
      problem={problem}
      retry={!invitation && problem ? () => void load() : undefined}
      signOut={
        signedIn && invitation && !families && problem ? () => void client.signOut() : undefined
      }
    >
      {invitation && (
        <Text style={houseText.dark}>
          <Text style={houseText.strong}>{invitation.inviterName}</Text> van{' '}
          <Text style={houseText.strong}>{organizationName}</Text> vraagt of jullie familie het
          licht wil aansteken. Dan sturen jullie verhalen en foto’s voor de krant van {residentName}
          , in {invitation.siteName}
          {invitation.accessScope === 'content_and_chat' && '. Later kunnen jullie ook chatten'}.
        </Text>
      )}
      {invitation && !signedIn && (
        <>
          <Action
            label="Steek het licht aan"
            tone="primary"
            onPress={() => signIn('/account-maken')}
          />
          <Action label="Ik heb al een account" tone="link" onPress={() => signIn('/inloggen')} />
        </>
      )}
      {signedIn && families?.length === 0 && (
        <>
          <Text style={houseText.dark}>
            Jullie familie heeft hier nog geen brievenbus. Hang die eerst op, dan kom je terug.
          </Text>
          <Action
            label="Hang onze bus op"
            tone="primary"
            onPress={() => router.push({ pathname: '/families/nieuw', params: { terug: 'ja' } })}
          />
        </>
      )}
      {signedIn && families && families.length > 0 && (
        <>
          {families.length > 1 && (
            <View accessibilityRole="radiogroup" accessibilityLabel="Welke familie schrijft?">
              <Text style={[houseText.dark, houseText.strong]}>Welke familie schrijft?</Text>
              {families.map(({ id, name }) => (
                <Check
                  key={id}
                  role="radio"
                  label={name}
                  checked={id === familyId}
                  onPress={() => setFamilyId(id)}
                />
              ))}
            </View>
          )}
          <Check
            role="checkbox"
            label={`${chosen?.name ?? 'Deze familie'} schrijft voor ${residentName}. ${organizationName} ziet de naam van onze familie.`}
            checked={agrees}
            onPress={() => setAgrees(!agrees)}
          />
          <Check
            role="checkbox"
            label={`${organizationName} mag onze krant afdrukken en bezorgen. Dit hoeft niet.`}
            checked={mayPrint}
            onPress={() => setMayPrint(!mayPrint)}
          />
          <Text style={houseText.dark}>Stoppen kan altijd, met één tik.</Text>
          <Action
            label="Steek het licht aan"
            tone="primary"
            busy={busy}
            onPress={() => void accept()}
          />
        </>
      )}
      {invitation && (!signedIn || families) && (
        <Action
          label="Nee, liever niet"
          tone="link"
          onPress={() =>
            confirmStop(
              'Liever niet?',
              'Het huis ziet dat jullie niet meedoen. De uitnodiging werkt daarna niet meer.',
              'Zeg nee',
              () => void decline(),
            )
          }
        />
      )}
    </InvitationScreen>
  );
}

function Check(props: {
  role: 'checkbox' | 'radio';
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  const { role, label, checked, onPress } = props;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked }}
      onPress={onPress}
      style={styles.check}
    >
      <View style={[styles.box, role === 'radio' && styles.round, checked && styles.boxChecked]}>
        {checked && <Text style={styles.tick}>✓</Text>}
      </View>
      <Text style={[houseText.dark, styles.label]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  check: { minHeight: 48, flexDirection: 'row', gap: 14, alignItems: 'flex-start', paddingTop: 8 },
  box: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.night,
  },
  round: { borderRadius: 14 },
  boxChecked: { borderColor: colors.mailbox, backgroundColor: colors.mailbox },
  tick: {
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 17,
    lineHeight: 22,
  },
  label: { flex: 1 },
});
