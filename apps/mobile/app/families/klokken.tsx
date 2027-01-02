import {
  describeProblem,
  notificationBells,
  type NotificationKind,
  type NotificationPreferences,
  notificationPreferencesSchema,
  ringingText,
} from '@fgos/contracts';
import { belfryColors, colors } from '@fgos/design';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Action } from '../../components/action';
import { BellFloor, belfryText } from '../../components/belfry';
import { Back } from '../../components/platform';
import type { ApiClient } from '../../lib/api-client';
import {
  askForBells,
  type BellState,
  bellState,
  hearsServer,
  ringNow,
  tuneBells,
} from '../../lib/bells';
import { useSession } from '../../lib/session';
import { useLoaded } from '../../lib/use-loaded';

const SECONDS = 5;
const read = (client: ApiClient) =>
  client.request('/me/notifications', { schema: notificationPreferencesSchema });

/** The belfry, with a bell for everything that can ring. */
export default function BellsScreen() {
  const { client } = useSession();
  const insets = useSafeAreaInsets();
  const { data, problem, load } = useLoaded(read);
  const [wishes, setWishes] = useState<NotificationPreferences>();
  const [refusal, setRefusal] = useState<string>();
  const [state, setState] = useState<BellState>();
  const [rung, setRung] = useState(false);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const shown = wishes ?? data;

  // Also after a visit to the settings of the phone.
  useFocusEffect(
    useCallback(() => {
      const look = () => void bellState().then(setState, () => setState('elsewhere'));
      look();
      const coming = AppState.addEventListener('change', (next) => {
        if (next === 'active') look();
      });
      return () => coming.remove();
    }, []),
  );

  const choose = (kind: NotificationKind, rings: boolean) => {
    if (!shown) return;
    const next = { ...shown, [kind]: rings };
    setWishes(next);
    // One after the other, so the last choice is the one that stays.
    saving.current = saving.current.then(async () => {
      const result = await client.request('/me/notifications', {
        method: 'PUT',
        body: next,
        schema: notificationPreferencesSchema,
      });
      setRefusal(result.ok ? undefined : describeProblem(result.status));
      if (result.ok) return tuneBells(client);
      await load();
      setWishes(undefined);
    });
  };
  const ring = async () => {
    await ringNow(SECONDS);
    setRung(true);
  };

  const alert = problem ?? refusal;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
    >
      <View style={styles.top}>
        <Back color={colors.night} />
        <Text accessibilityRole="header" style={[belfryText.title, styles.title]}>
          Waarvoor luiden we?
        </Text>
      </View>
      {alert && (
        <Text accessibilityRole="alert" style={belfryText.problem}>
          {alert}
        </Text>
      )}
      {problem && !shown && (
        <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
      )}
      {!shown && !problem && <ActivityIndicator color={colors.night} size="large" />}
      <View style={styles.wall}>
        {shown && (
          <View style={styles.column}>
            <Permission
              state={state}
              ask={() => void askForBells(client).then(setState, () => undefined)}
            />
            {notificationBells.map(({ kind, title, text }) => (
              <BellFloor
                key={kind}
                title={title}
                text={text}
                rings={shown[kind]}
                onChange={(rings) => choose(kind, rings)}
              />
            ))}
          </View>
        )}
      </View>
      {shown && (
        <View style={[styles.foot, { paddingBottom: insets.bottom + 20 }]}>
          <View style={[styles.column, styles.words]}>
            <Text style={belfryText.strong}>{ringingText}</Text>
            {!hearsServer && state !== 'elsewhere' && (
              <Text style={belfryText.body}>
                In deze proefversie luiden de eerste twee klokken. De andere drie volgen zodra de
                app in de winkel staat.
              </Text>
            )}
            {state === 'on' && (
              <Action label="Laat de klok eens horen" tone="night" onPress={() => void ring()} />
            )}
            {rung && (
              <Text accessibilityLiveRegion="polite" style={belfryText.body}>
                Over {SECONDS} seconden luidt ze. Vergrendel je telefoon, dan zie je hoe dat
                eruitziet.
              </Text>
            )}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

/** What stands in the way of every bell, and the way out. */
function Permission({ state, ask }: { state: BellState | undefined; ask: () => void }) {
  if (state === undefined || state === 'on') return null;
  const text = {
    ask: 'Je telefoon laat nog geen klok horen.',
    off: 'Meldingen van Family Gazette staan uit op deze telefoon.',
    elsewhere: 'Hier kan de klok niet luiden. Je keuze geldt voor de app op je telefoon.',
  }[state];
  return (
    <View style={styles.permission}>
      <Text style={belfryText.strong}>{text}</Text>
      {state === 'ask' && <Action label="Zet de klok aan" tone="primary" onPress={ask} />}
      {state === 'off' && (
        <Action
          label="Open de instellingen"
          tone="primary"
          onPress={() => void Linking.openSettings()}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.apricot },
  content: { flexGrow: 1, gap: 18 },
  title: { flex: 1, fontSize: 28, lineHeight: 34, paddingTop: 5 },
  top: { flexDirection: 'row', gap: 4, paddingLeft: 8, paddingRight: 20 },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center' },
  wall: { flexGrow: 1, backgroundColor: belfryColors.wall },
  permission: { gap: 12, padding: 18, backgroundColor: colors.paper },
  foot: { marginTop: -18, padding: 18, backgroundColor: belfryColors.ledge },
  words: { gap: 14 },
});
