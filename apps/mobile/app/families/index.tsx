import {
  describeOwnWork,
  describeProblem,
  familyPageSchema,
  organizationPageSchema,
  ownFamilyRoleDescriptions,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Action } from '../../components/action';
import { PostScreen } from '../../components/post-screen';
import { useSession } from '../../lib/session';

const paint = [colors.mailbox, colors.door, colors.night];

interface Letterbox {
  id: string;
  name: string;
  role: string;
  open: () => void;
}

function LetterboxButton({ box, color }: { box: Letterbox; color: string | undefined }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={box.open}
      style={({ pressed }) => [styles.box, { backgroundColor: color, opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={styles.slot} />
      <View style={styles.plate}>
        <Text style={styles.name}>{box.name}</Text>
      </View>
      <Text style={styles.role}>{box.role}</Text>
    </Pressable>
  );
}

export default function FamiliesScreen() {
  const { client } = useSession();
  const [boxes, setBoxes] = useState<Letterbox[]>();
  const [problem, setProblem] = useState<string>();

  const load = useCallback(async () => {
    const [families, organizations] = await Promise.all([
      client.request('/families?limit=100', { schema: familyPageSchema }),
      client.request('/organizations?limit=100', { schema: organizationPageSchema }),
    ]);
    // A failed reload keeps the letterboxes that were already there.
    if (!families.ok) return setProblem(describeProblem(families.status));
    if (!organizations.ok) return setProblem(describeProblem(organizations.status));
    setProblem(undefined);
    setBoxes([
      ...families.data.items.map(({ id: familyId, name, role }) => ({
        id: familyId,
        name,
        role: ownFamilyRoleDescriptions[role],
        open: () => router.push({ pathname: '/families/[familyId]', params: { familyId } }),
      })),
      ...organizations.data.items.map(({ id: organizationId, legalName, role }) => ({
        id: organizationId,
        name: legalName,
        role: describeOwnWork(role),
        open: () =>
          router.push({
            pathname: '/organisaties/[organizationId]',
            params: { organizationId },
          }),
      })),
    ]);
  }, [client]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <PostScreen background="dawn">
      <Text accessibilityRole="header" style={styles.title}>
        Jouw brievenbussen
      </Text>
      {problem && (
        <>
          <Text accessibilityRole="alert" style={styles.text}>
            {problem}
          </Text>
          <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
        </>
      )}
      {!boxes && !problem && <ActivityIndicator color={colors.night} size="large" />}
      {boxes && (
        <>
          <Text style={styles.text}>
            {boxes.length > 0
              ? 'Open een bus om te zien wie de krant krijgt.'
              : 'Er hangt nog geen bus. Hang de eerste op voor je familie.'}
          </Text>
          {boxes.map((box, index) => (
            <LetterboxButton key={box.id} box={box} color={paint[index % paint.length]} />
          ))}
        </>
      )}
      <Action
        label="Hang een nieuwe bus op"
        tone="dashed"
        onPress={() => router.push('/families/nieuw')}
      />
      <Action
        label="Ik heb een uitnodiging"
        tone="link"
        onPress={() => router.push('/uitnodiging')}
      />
      <Action
        label="Ik kreeg een cadeau"
        tone="link"
        onPress={() => router.push('/families/cadeau')}
      />
      <Action label="Jouw gegevens" tone="link" onPress={() => router.push('/families/gegevens')} />
      <Action label="Uitloggen" tone="link" onPress={() => void client.signOut()} />
    </PostScreen>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 34,
    lineHeight: 38,
  },
  text: {
    color: colors.night,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 18,
    lineHeight: 26,
  },
  box: { alignItems: 'flex-start', gap: 8, borderRadius: 14, padding: 20 },
  slot: {
    width: 102,
    height: 12,
    alignSelf: 'flex-end',
    marginBottom: 10,
    borderRadius: 3,
    backgroundColor: '#5E0F16',
  },
  plate: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    backgroundColor: colors.paper,
  },
  name: { color: colors.night, fontFamily: 'NunitoSans_800ExtraBold', fontSize: 19 },
  role: { color: colors.paper, fontFamily: 'NunitoSans_500Medium', fontSize: 16 },
});
