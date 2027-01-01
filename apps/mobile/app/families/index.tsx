import { describeProblem, roleDescriptions, type Tenant, tenantPageSchema } from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Action } from '../../components/action';
import { PostScreen } from '../../components/post-screen';
import { useSession } from '../../lib/session';

const paint = [colors.mailbox, colors.door, colors.night];

function Letterbox({ tenant, color }: { tenant: Tenant; color: string | undefined }) {
  return (
    <View accessible style={[styles.box, { backgroundColor: color }]}>
      <View style={styles.slot} />
      <View style={styles.plate}>
        <Text style={styles.name}>{tenant.name}</Text>
      </View>
      <Text style={styles.role}>{roleDescriptions[tenant.role]}</Text>
    </View>
  );
}

export default function FamiliesScreen() {
  const { client } = useSession();
  const [tenants, setTenants] = useState<Tenant[]>();
  const [problem, setProblem] = useState<string>();

  const load = useCallback(async () => {
    const result = await client.request('/tenants?limit=100', { schema: tenantPageSchema });
    // A failed reload keeps the letterboxes that were already there.
    if (result.ok) setTenants(result.data.items);
    setProblem(result.ok ? undefined : describeProblem(result.status));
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
      {!tenants && !problem && <ActivityIndicator color={colors.night} size="large" />}
      {tenants && (
        <>
          <Text style={styles.text}>
            {tenants.length > 0
              ? 'Binnenkort lees en maak je hier jullie kranten.'
              : 'Er hangt nog geen bus. Hang de eerste op voor je familie.'}
          </Text>
          {tenants.map((tenant, index) => (
            <Letterbox key={tenant.id} tenant={tenant} color={paint[index % paint.length]} />
          ))}
        </>
      )}
      <Action
        label="Hang een nieuwe bus op"
        tone="dashed"
        onPress={() => router.push('/families/nieuw')}
      />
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
