import {
  type AssistanceSettings,
  assistanceSettingsSchema,
  decisionProblems,
  describeProblem,
  describeProposal,
  languageName,
  lastMonth,
  latestLayoutRunSchema,
  layoutProblems,
  type LayoutRun,
  layoutRunSchema,
  type LayoutSuggestion,
  type Message,
  messageSchema,
  previewPage,
} from '@fgos/contracts';
import { colors, signColors } from '@fgos/design';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Action } from '../../../components/action';
import { OutsideHelp, SignScreen, signText, SignWaiting } from '../../../components/sign';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { readReceiver, type Receiver } from '../../../lib/editions';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';
import { useWaiting } from '../../../lib/use-waiting';

interface Desk {
  recipient: Receiver;
  settings: AssistanceSettings;
  run: LayoutRun | null;
  /** The messages that the suggestions are about. */
  messages: Map<string, Message>;
}

const DAY = 24 * 60 * 60 * 1_000;
const periods = [
  { days: 30, label: 'Laatste maand' },
  { days: 91, label: 'Laatste 3 maanden' },
  { days: 365, label: 'Laatste jaar' },
];

/** What waits for a yes before someone's gazette is composed. */
export default function GazetteScreen() {
  const { familyId, recipientId } = useLocalSearchParams<{
    familyId: string;
    recipientId: string;
  }>();
  const { client } = useSession();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const [days, setDays] = useState(30);
  const family = `/families/${encodeURIComponent(familyId)}`;
  const recipientPart = encodeURIComponent(recipientId);
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<Desk>> => {
      const [recipient, settings, latest] = await Promise.all([
        readReceiver(api, familyId, recipientId),
        api.request(`${family}/assistance`, { schema: assistanceSettingsSchema }),
        api.request(`${family}/layout-suggestions?recipientId=${recipientPart}`, {
          schema: latestLayoutRunSchema,
        }),
      ]);
      if (!recipient.ok) return recipient;
      if (!settings.ok) return settings;
      if (!latest.ok) return latest;
      const { run } = latest.data;
      const ids = run
        ? [
            ...previewPage(run).messageIds,
            ...run.suggestions.flatMap(({ proposal }) =>
              'messageId' in proposal ? [proposal.messageId] : [],
            ),
          ]
        : [];
      const found = await Promise.all(
        [...new Set(ids)].map((id) => api.request(`/messages/${id}`, { schema: messageSchema })),
      );
      const messages = new Map(
        found.flatMap((result) => (result.ok ? [[result.data.id, result.data] as const] : [])),
      );
      return {
        ok: true,
        data: { recipient: recipient.data, settings: settings.data, run, messages },
      };
    },
    [family, familyId, recipientId, recipientPart],
  );
  const { data, problem, load } = useLoaded(read);
  const waiting = data?.run?.status === 'queued';
  useWaiting(waiting, load);
  if (!data) return <SignWaiting problem={problem} retry={() => void load()} />;

  const { recipient, settings, run, messages } = data;
  const usable = run?.status === 'ready' && !run.outdated ? run : undefined;
  const act = async (work: () => Promise<ApiResult<unknown>>, problems: Record<number, string>) => {
    setBusy(true);
    const result = await work();
    setRefusal(result.ok ? undefined : describeProblem(result.status, problems));
    await load();
    setBusy(false);
  };
  const ask = () => {
    const { periodEnd } = lastMonth();
    const periodStart = new Date(Date.parse(periodEnd) - days * DAY).toISOString().slice(0, 10);
    return client.request(`${family}/layout-suggestions`, {
      method: 'POST',
      body: { recipientId, periodStart, periodEnd },
      schema: layoutRunSchema,
    });
  };
  const decide = ({ id }: LayoutSuggestion, decision: 'accept' | 'reject') =>
    void act(
      () =>
        client.request(`/layout-suggestions/${id}/${decision}`, {
          method: 'POST',
          schema: layoutRunSchema,
        }),
      decisionProblems,
    );

  const state = waiting
    ? 'We kijken hoe alles op het blad past. Dit duurt meestal maar even.'
    : run?.status === 'failed'
      ? 'Het lukte niet om voorstellen te maken. Probeer het opnieuw.'
      : run?.outdated
        ? 'De berichten zijn veranderd sinds de vorige voorstellen. Vraag er nieuwe.'
        : undefined;

  return (
    <SignScreen
      title={`Krant voor ${recipient.displayName}`}
      text={`In het ${languageName(recipient.locale)}`}
      problem={refusal ?? problem}
      ground="road"
    >
      <View style={styles.noon}>
        <View style={styles.column}>
          <Action
            label="Lees de vertalingen na"
            tone="secondary"
            onPress={() =>
              router.push({
                pathname: '/families/[familyId]/vertalingen',
                params: { familyId, locale: recipient.locale },
              })
            }
          />
          <View style={styles.intro}>
            {usable && <Preview run={usable} messages={messages} />}
            <View style={styles.introText}>
              <Text accessibilityRole="header" style={signText.heading}>
                Geel is tijdelijk
              </Text>
              <Text style={signText.body}>
                Er verandert niets tot jij ja zegt, en aan jullie woorden raakt niemand.
              </Text>
            </View>
          </View>
        </View>
      </View>
      <View style={[styles.column, styles.posts]}>
        {state && <Text style={[signText.strong, { color: colors.night }]}>{state}</Text>}
        {usable?.suggestions.map((suggestion) => (
          <Post
            key={suggestion.id}
            suggestion={suggestion}
            locale={usable.locale}
            authorOf={(id) => messages.get(id)?.authorName}
            busy={busy}
            decide={decide}
          />
        ))}
        {!waiting && (
          <View style={styles.ask}>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Welke berichten"
              style={styles.periods}
            >
              {periods.map((period) => (
                <Pressable
                  key={period.days}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: period.days === days }}
                  onPress={() => setDays(period.days)}
                  style={[styles.period, period.days === days && styles.chosen]}
                >
                  <Text
                    style={[
                      signText.strong,
                      { color: period.days === days ? colors.paper : colors.night },
                    ]}
                  >
                    {period.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Action
              label={usable ? 'Vraag nieuwe voorstellen' : 'Vraag voorstellen'}
              tone={usable ? 'link' : 'night'}
              busy={busy}
              onPress={() => void act(ask, layoutProblems)}
            />
          </View>
        )}
        <Action
          label="Maak de krant op in de kiosk"
          tone="primary"
          onPress={() =>
            router.push({
              pathname: '/families/[familyId]/nieuwe-krant',
              params: { familyId, type: 'gazette', recipientId },
            })
          }
        />
      </View>
      <OutsideHelp settings={settings} changed={load} />
    </SignScreen>
  );
}

function Post(props: {
  suggestion: LayoutSuggestion;
  locale: string;
  authorOf: (messageId: string) => string | undefined;
  busy: boolean;
  decide: (suggestion: LayoutSuggestion, decision: 'accept' | 'reject') => void;
}) {
  const { suggestion, locale, authorOf, busy, decide } = props;
  const { status, proposal } = suggestion;
  const { kind, title, detail, quote } = describeProposal(proposal, authorOf);
  const accepted = status === 'accepted';
  const { plate, ink } = accepted
    ? signColors.blue
    : status === 'rejected'
      ? { plate: colors.paper, ink: colors.night }
      : signColors.yellow;
  const said = accepted ? ', goedgekeurd' : status === 'rejected' ? ', liever niet' : '';
  return (
    <View style={[styles.post, { backgroundColor: plate }]}>
      <View accessible>
        <Text style={[signText.strong, { color: ink }]}>
          {kind}
          {said}
        </Text>
        <Text
          accessibilityLanguage={quote ? locale : undefined}
          style={[signText.heading, { color: ink }]}
        >
          {quote ? `“${title}”` : title}
        </Text>
        <Text style={[signText.body, { color: ink }]}>{detail}</Text>
      </View>
      <View style={styles.choice}>
        {!accepted && (
          <Action
            label={status === 'rejected' ? 'Toch wel' : 'Doe maar'}
            tone={status === 'rejected' ? 'link' : 'night'}
            busy={busy}
            onPress={() => decide(suggestion, 'accept')}
          />
        )}
        {status !== 'rejected' && (
          <Action
            label={accepted ? 'Toch niet' : 'Liever niet'}
            tone={accepted ? 'linkOnDark' : 'link'}
            busy={busy}
            onPress={() => decide(suggestion, 'reject')}
          />
        )}
      </View>
    </View>
  );
}

/** The first page in miniature. Lines stand for the words, so nobody reads them as final. */
function Preview({ run, messages }: { run: LayoutRun; messages: Map<string, Message> }) {
  const { template, headline, crops, messageIds } = previewPage(run);
  const photos = messageIds.flatMap((id) => messages.get(id)?.media.slice(0, 1) ?? []);
  const title = headline && (
    <Text key="title" style={styles.headline} numberOfLines={3}>
      {headline}
    </Text>
  );
  const pictures = photos.length > 0 && (
    <View key="pictures" style={[styles.pictures, template === 'photo_first' && { flex: 3 }]}>
      {photos.map(({ id, displayUrl }) => {
        const crop = crops.find(({ mediaId }) => mediaId === id);
        return (
          <Image
            key={id}
            source={displayUrl ? { uri: displayUrl, cacheKey: `${id}-display` } : undefined}
            contentFit="cover"
            contentPosition={
              crop ? { left: `${crop.focusX * 100}%`, top: `${crop.focusY * 100}%` } : 'center'
            }
            style={styles.flexible}
          />
        );
      })}
    </View>
  );
  const lines = (
    <View key="lines" style={styles.lines}>
      {Array.from({ length: 24 }, (_, line) => (
        <View key={line} style={styles.line} />
      ))}
    </View>
  );
  const order =
    template === 'photo_first'
      ? [pictures, title, lines]
      : template === 'text_first'
        ? [title, lines, pictures]
        : [title, pictures, lines];
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Voorbeeld van de eerste bladzijde"
      style={styles.page}
    >
      {order}
    </View>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 20 },
  noon: {
    paddingBottom: 24,
    borderBottomWidth: 12,
    borderBottomColor: '#FFF4DF',
    backgroundColor: colors.noon,
    marginTop: -12,
    paddingTop: 4,
  },
  intro: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, alignItems: 'center', marginTop: 20 },
  introText: { flexGrow: 1, flexBasis: 150, flexShrink: 1, gap: 6 },
  page: {
    width: 146,
    aspectRatio: 210 / 297,
    gap: 7,
    overflow: 'hidden',
    padding: 9,
    borderWidth: 4,
    borderColor: colors.night,
    backgroundColor: colors.paper,
  },
  headline: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 15,
    lineHeight: 17,
  },
  pictures: { flex: 1, flexDirection: 'row', gap: 5 },
  lines: { flex: 1, gap: 5, overflow: 'hidden' },
  line: { height: 3, backgroundColor: '#C9CED6' },
  posts: { gap: 14, paddingVertical: 24 },
  post: {
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 4,
    borderColor: colors.night,
    borderRadius: 14,
  },
  choice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  ask: { gap: 12, marginTop: 6 },
  periods: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  period: {
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 3,
    borderColor: colors.night,
    borderRadius: 6,
    backgroundColor: colors.paper,
  },
  chosen: { backgroundColor: colors.night },
});
