import {
  billingDay,
  describeProblem,
  describeSubscription,
  formatMoney,
  paymentName,
  paymentStatusTexts,
  type PaymentView,
  planPerks,
  planProblems,
  planUsage,
  subscriptionOverviewSchema,
  subscriptionTitle,
  withdrawLabel,
} from '@fgos/contracts';
import { colors, gardenColors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Action } from '../../../components/action';
import { GardenScreen, gardenText } from '../../../components/garden';
import { confirmStop } from '../../../components/house-screen';
import type { ApiClient } from '../../../lib/api-client';
import { readGarden } from '../../../lib/garden';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';
import { website } from '../../../lib/website';

/** What grows in the garden of one family. Choosing and paying is on the website. */
export default function SubscriptionScreen() {
  const { familyId } = useLocalSearchParams<{ familyId: string }>();
  const { client } = useSession();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const read = useCallback((api: ApiClient) => readGarden(api, familyId), [familyId]);
  const { data, problem, load } = useLoaded(read);
  if (!data) {
    return (
      <GardenScreen
        title={problem ? 'Hier groeit even niets' : 'Even kijken'}
        plant="sprout"
        problem={problem}
      >
        {problem ? (
          <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
        ) : (
          <ActivityIndicator color={colors.paper} size="large" />
        )}
      </GardenScreen>
    );
  }

  const { overview, plant, payments } = data;
  const { subscription, entitlements, canManage, canRedeem } = overview;
  const path = `/families/${encodeURIComponent(familyId)}`;
  const visit = (to: string) => void Linking.openURL(website(to)).catch(() => undefined);
  const stop = async () => {
    setBusy(true);
    const result = await client.request(`${path}/subscription/cancel`, {
      method: 'POST',
      schema: subscriptionOverviewSchema,
    });
    setRefusal(result.ok ? undefined : describeProblem(result.status, planProblems));
    await load();
    setBusy(false);
  };
  return (
    <GardenScreen
      title={subscriptionTitle(overview)}
      text={describeSubscription(overview)}
      plant={plant}
      problem={problem}
    >
      {payments && payments.length > 0 && (
        <View>
          <Text accessibilityRole="header" style={gardenText.heading}>
            Betalingen
          </Text>
          {payments.map((payment) => (
            <Payment key={payment.id} payment={payment} visit={visit} />
          ))}
        </View>
      )}
      <View>
        <Text accessibilityRole="header" style={gardenText.heading}>
          Wat jullie hebben
        </Text>
        {planPerks(entitlements).map((perk) => (
          <Text key={perk} style={gardenText.body}>
            {perk}
          </Text>
        ))}
      </View>
      <View>
        {planUsage(overview).map(({ label, text }) => (
          <View key={label} accessible style={styles.row}>
            <Text style={[gardenText.body, styles.flexible]}>{label}</Text>
            <Text style={gardenText.strong}>{text}</Text>
          </View>
        ))}
      </View>
      {refusal && (
        <Text accessibilityRole="alert" style={gardenText.problem}>
          {refusal}
        </Text>
      )}
      {canManage ? (
        <>
          <Action
            label={subscription ? 'Kies een ander abonnement' : 'Kies een abonnement'}
            tone="lamp"
            onPress={() => visit(`${path}/abonnement/kiezen`)}
          />
          <Text style={gardenText.body}>Kiezen en betalen doe je op de website.</Text>
        </>
      ) : (
        <Text style={gardenText.body}>
          Wie het account van de familie beheert, kiest het abonnement en betaalt het.
        </Text>
      )}
      {canRedeem && (
        <Action
          label="Ik heb een zakje gekregen"
          tone="linkOnDark"
          onPress={() => router.push('/families/cadeau')}
        />
      )}
      {payments && payments.length > 0 && (
        <Action
          label={withdrawLabel}
          tone="linkOnDark"
          onPress={() => router.push('/families/aankopen')}
        />
      )}
      {canManage && subscription?.renewal && (
        <Action
          label="Zet het abonnement stop"
          tone="linkOnDark"
          busy={busy}
          onPress={() =>
            confirmStop(
              'Het abonnement stopzetten?',
              subscription.status === 'past_due'
                ? 'Dan stopt het meteen, en je betaalt niets meer. Alles wat er is, blijft bewaard.'
                : `Dan houden jullie alles tot ${billingDay(subscription.currentPeriodEnd)}. Daarna betaal je niets meer. Alles wat er is, blijft bewaard.`,
              'Zet het stop',
              () => void stop(),
            )
          }
        />
      )}
    </GardenScreen>
  );
}

function Payment({ payment, visit }: { payment: PaymentView; visit: (path: string) => void }) {
  const day = billingDay(payment.paidAt ?? payment.createdAt);
  const amount = formatMoney(payment.amountMinor, payment.currency);
  const status = paymentStatusTexts[payment.status];
  const paper = payment.receiptNumber !== null;
  return (
    <Pressable
      accessibilityRole={paper ? 'link' : 'text'}
      accessibilityLabel={`${paper ? 'Betaalbewijs van ' : ''}${day}, ${paymentName(payment)}, ${amount}, ${status}`}
      disabled={!paper}
      onPress={() => visit(`/betaling/${payment.id}/bewijs`)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.flexible}>
        <Text style={gardenText.body}>{day}</Text>
        <Text style={gardenText.body}>{status}</Text>
      </View>
      <Text style={[gardenText.strong, paper && styles.link]}>{amount}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: gardenColors.furrow,
  },
  pressed: { opacity: 0.7 },
  link: { textDecorationLine: 'underline' },
});
