import {
  composeEditionProblems,
  createEditionProblems,
  describePeriod,
  describeProblem,
  editionDetailSchema,
  type Family,
  familySchema,
  periodChoices,
  suggestPeriod,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Action } from '../../../components/action';
import { EditionWishes, Tickets, type Wishes } from '../../../components/edition-fields';
import { KioskScreen, kioskText, KioskWaiting, Peg } from '../../../components/kiosk';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { readReceivers, type Receiver } from '../../../lib/editions';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';

type Kind = 'gazette' | 'yearbook';

export default function NewEdition() {
  const params = useLocalSearchParams<{ familyId: string; type?: string; recipientId?: string }>();
  const { familyId, recipientId } = params;
  const type: Kind = params.type === 'yearbook' ? 'yearbook' : 'gazette';
  const insets = useSafeAreaInsets();
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<{ family: Family; receivers: Receiver[] }>> => {
      const [family, receivers] = await Promise.all([
        api.request(`/families/${encodeURIComponent(familyId)}`, { schema: familySchema }),
        readReceivers(api, familyId),
      ]);
      if (!family.ok) return family;
      if (!receivers.ok) return receivers;
      return { ok: true, data: { family: family.data, receivers: receivers.data } };
    },
    [familyId],
  );
  const { data, problem, load } = useLoaded(read);
  if (!data) return <KioskWaiting problem={problem} retry={() => void load()} />;

  const chosen = data.receivers.find(({ id }) => id === recipientId) ?? data.receivers[0];
  return (
    <KioskScreen
      title={type === 'yearbook' ? 'Een nieuw jaarboek' : 'Een nieuwe krant'}
      text="Van alles wat in die dagen aan de waslijn hangt. Jij leest de bladzijden na voor er iets gedrukt wordt."
      problem={problem}
    >
      <View style={[styles.column, { paddingBottom: insets.bottom + 28 }]}>
        <View style={styles.paper}>
          <Peg />
          {chosen ? (
            <Order
              family={data.family}
              type={type}
              receivers={data.receivers}
              firstId={chosen.id}
            />
          ) : (
            <Text style={kioskText.body}>
              Er staat nog geen huis in jullie straat. Voeg eerst iemand toe die de krant mag
              krijgen.
            </Text>
          )}
        </View>
      </View>
    </KioskScreen>
  );
}

function Order(props: {
  family: Family;
  type: Kind;
  receivers: readonly Receiver[];
  firstId: string;
}) {
  const { family, type, receivers, firstId } = props;
  const { client } = useSession();
  const book = type === 'yearbook';
  const periods = periodChoices(type, family.createdAt);
  const [recipientId, setRecipientId] = useState(firstId);
  const [start, setStart] = useState(() => suggestPeriod(type, family.createdAt).periodStart);
  const [wishes, setWishes] = useState<Wishes>({ title: '', grouping: 'month' });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const order = async (): Promise<string | undefined> => {
    const period = periods.find(({ periodStart }) => periodStart === start);
    if (!period) return describeProblem(400, createEditionProblems);
    const title = wishes.title.trim();
    const post = (path: string, body?: unknown) =>
      client.request(path, { method: 'POST', body, schema: editionDetailSchema });
    const created = await post(`/families/${family.id}/editions`, {
      recipientId,
      publicationType: type,
      ...period,
      grouping: wishes.grouping,
      ...(title && { title }),
    });
    if (!created.ok) return describeProblem(created.status, createEditionProblems);
    const composed = await post(`/editions/${created.data.id}/compose`, {});
    if (!composed.ok) {
      // Nothing was made yet, so nobody needs to find an empty one at the kiosk.
      await post(`/editions/${created.data.id}/cancel`);
      return describeProblem(composed.status, composeEditionProblems);
    }
    router.replace({
      pathname: '/families/[familyId]/proef',
      params: { familyId: family.id, editionId: composed.data.id },
    });
    return undefined;
  };

  return (
    <>
      <Tickets
        legend="Voor wie"
        options={receivers.map(({ id, displayName }) => ({ value: id, label: displayName }))}
        value={recipientId}
        onChange={setRecipientId}
      />
      <Tickets
        legend={book ? 'Welk jaar' : 'Welke maand'}
        options={periods.map((period) => ({
          value: period.periodStart,
          label: describePeriod(period),
        }))}
        value={start}
        onChange={setStart}
      />
      <EditionWishes book={book} value={wishes} onChange={setWishes} />
      {problem && (
        <Text accessibilityRole="alert" style={[kioskText.strong, styles.problem]}>
          {problem}
        </Text>
      )}
      <Action
        label={book ? 'Maak het jaarboek op' : 'Maak de krant op'}
        tone="primary"
        busy={busy}
        onPress={() => {
          setBusy(true);
          void order().then((refused) => {
            setProblem(refused);
            setBusy(false);
          });
        }}
      />
      <Action
        label="Eerst de vertalingen en voorstellen nalezen"
        tone="link"
        onPress={() =>
          router.push({
            pathname: '/families/[familyId]/krant',
            params: { familyId: family.id, recipientId },
          })
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  column: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 62,
  },
  paper: { gap: 20, padding: 18, paddingTop: 30, backgroundColor: colors.paper },
  problem: { padding: 12, backgroundColor: colors.lamp },
});
