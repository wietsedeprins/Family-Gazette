import {
  billingDay,
  calendarLeaf,
  calendarLeaves,
  daysLeftText,
  dayText,
  describePurchase,
  formatMoney,
  paymentName,
  type Purchase,
  purchasePageSchema,
  todayInBelgium,
  withdrawLabel,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Action } from '../../components/action';
import { Calendar, CalendarScreen, calendarText, Leaves } from '../../components/calendar';
import type { ApiClient } from '../../lib/api-client';
import { useLoaded } from '../../lib/use-loaded';

const read = (api: ApiClient) =>
  api.request('/me/purchases?limit=50', { schema: purchasePageSchema });

/** What this person paid, each with the days that are left to think it over. */
export default function PurchasesScreen() {
  const { data, problem, load } = useLoaded(read);
  const today = todayInBelgium();
  const first = data?.items.find(({ canWithdraw }) => canWithdraw);
  return (
    <CalendarScreen
      title="Je aankopen"
      text="Je hebt 14 dagen bedenktijd. Een reden hoeft niet."
      below={
        first?.lastDay && (
          <>
            <Text accessibilityRole="header" style={calendarText.heading}>
              Tot en met {dayText(first.lastDay)}
            </Text>
            <Leaves
              leaves={calendarLeaves({ paidOn: first.paidOn, lastDay: first.lastDay }, today)}
            />
          </>
        )
      }
    >
      {problem && (
        <>
          <Text accessibilityRole="alert" style={calendarText.problem}>
            {problem}
          </Text>
          <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
        </>
      )}
      {!data && !problem && <ActivityIndicator color={colors.night} size="large" />}
      {data?.items.length === 0 && (
        <Text style={calendarText.strong}>Je kocht nog niets. Er valt niets te herroepen.</Text>
      )}
      {data?.items.map((purchase) => (
        <Card key={purchase.id} purchase={purchase} today={today} />
      ))}
    </CalendarScreen>
  );
}

function Card({ purchase, today }: { purchase: Purchase; today: string }) {
  const { canWithdraw, lastDay, withdrawnAt, forName, receiptNumber } = purchase;
  const leaf = calendarLeaf(today);
  const amount = formatMoney(purchase.amountMinor, purchase.currency);
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        {canWithdraw && lastDay ? (
          <Calendar
            width={76}
            head={leaf.month}
            number={leaf.number}
            foot={daysLeftText(lastDay, today)}
          />
        ) : (
          <Calendar
            width={76}
            head="bedenktijd"
            number="0"
            foot={withdrawnAt ? 'herroepen' : 'voorbij'}
          />
        )}
        <View style={styles.flexible}>
          <Text accessibilityRole="header" style={calendarText.heading}>
            {paymentName(purchase)}
          </Text>
          <Text style={calendarText.body}>
            {forName && `Voor ${forName}. `}
            {amount}, betaald op {billingDay(purchase.paidOn)}. Nummer {receiptNumber}.
          </Text>
          <Text style={calendarText.strong}>{describePurchase(purchase, today)}</Text>
        </View>
      </View>
      {canWithdraw && (
        <Action
          label={withdrawLabel}
          tone="primary"
          onPress={() =>
            router.push({ pathname: '/families/herroepen', params: { aankoop: receiptNumber } })
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, padding: 16, borderRadius: 10, backgroundColor: colors.paper },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  flexible: { flex: 1, gap: 2 },
});
