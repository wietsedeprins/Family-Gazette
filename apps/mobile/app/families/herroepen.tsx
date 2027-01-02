import {
  afterWithdrawal,
  calendarLeaf,
  checkWithdrawalForm,
  confirmWithdrawLabel,
  dayText,
  describeProblem,
  formatMoney,
  momentText,
  todayInBelgium,
  userSchema,
  type Withdrawal,
  withdrawalProblems,
  withdrawalSchema,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Action } from '../../components/action';
import { Calendar, CalendarScreen, calendarText, TornPaper } from '../../components/calendar';
import { PostForm } from '../../components/post-form';
import type { ApiClient } from '../../lib/api-client';
import { useSession } from '../../lib/session';
import { useLoaded } from '../../lib/use-loaded';

const read = (api: ApiClient) => api.request('/me', { schema: userSchema });

/** The second step: who it is, where the proof goes, and the button that counts. */
export default function WithdrawScreen() {
  const { aankoop = '' } = useLocalSearchParams<{ aankoop?: string }>();
  const { client } = useSession();
  const { data: user, problem } = useLoaded(read);
  const [done, setDone] = useState<Withdrawal>();
  if (done) return <Done withdrawal={done} />;
  return (
    <CalendarScreen title="Toch maar niet?" text="Kijk even na of dit klopt.">
      {!user && !problem && <ActivityIndicator color={colors.night} size="large" />}
      {/* Without an answer about the person the form still works: it only starts empty. */}
      {(user || problem) && (
        <TornPaper>
          <PostForm
            submit={confirmWithdrawLabel}
            initial={{
              name: user?.displayName ?? '',
              email: user?.email ?? '',
              purchase: aankoop,
            }}
            fields={[
              { name: 'name', label: 'Je naam', autoComplete: 'name', textContentType: 'name' },
              {
                name: 'email',
                label: 'Je e-mailadres',
                autoComplete: 'email',
                textContentType: 'emailAddress',
                keyboardType: 'email-address',
              },
              { name: 'purchase', label: 'Welke aankoop? Het nummer staat op je betaalbewijs' },
            ]}
            check={checkWithdrawalForm}
            send={async (body) => {
              const result = await client.request('/withdrawals', {
                method: 'POST',
                body,
                schema: withdrawalSchema,
              });
              if (!result.ok) return describeProblem(result.status, withdrawalProblems);
              setDone(result.data);
              return undefined;
            }}
          />
          <Text style={calendarText.body}>Je krijgt meteen een bewijs per mail.</Text>
        </TornPaper>
      )}
    </CalendarScreen>
  );
}

function Done({ withdrawal }: { withdrawal: Withdrawal }) {
  const { receivedAt, purchase, email, refund } = withdrawal;
  const leaf = calendarLeaf(todayInBelgium());
  const facts = [
    ['Ontvangen', momentText(receivedAt)],
    ['Aankoop', purchase],
    [
      'Terug naar jou',
      refund
        ? `${formatMoney(refund.amountMinor, refund.currency)}, ten laatste op ${dayText(refund.latestOn)}`
        : 'We zoeken je aankoop op en laten je snel iets weten',
    ],
    ['Bewijs gestuurd naar', email],
  ] as const;
  return (
    <CalendarScreen done title="Afgescheurd en klaar">
      <Text accessibilityLiveRegion="polite" style={[calendarText.body, styles.onRed]}>
        We hebben je herroeping goed ontvangen.
      </Text>
      <TornPaper>
        {facts.map(([term, value]) => (
          <View key={term} accessible>
            <Text style={calendarText.strong}>{term}</Text>
            <Text style={calendarText.body}>{value}</Text>
          </View>
        ))}
        {refund && <Text style={calendarText.body}>{afterWithdrawal}</Text>}
      </TornPaper>
      <View style={styles.pad}>
        <Calendar width={170} head={leaf.month} number={leaf.number} foot="herroepen" />
      </View>
      <Action label="Terug naar je aankopen" tone="secondary" onPress={() => router.back()} />
    </CalendarScreen>
  );
}

const styles = StyleSheet.create({
  onRed: { color: colors.paper },
  pad: { alignItems: 'center', paddingVertical: 12, transform: [{ rotate: '7deg' }] },
});
