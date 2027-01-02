import {
  checkEdition,
  composeEditionProblems,
  describeEdition,
  describeProblem,
  type EditionDetail,
  editionDetailSchema,
  editionFailureText,
  editionName,
  editionProblems,
  type Family,
  familySchema,
  isPublished,
  isWaiting,
  mayApprove,
} from '@fgos/contracts';
import { colors, goodSvg, lookSvg } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Action } from '../../../components/action';
import { EditionWishes, type Wishes } from '../../../components/edition-fields';
import { confirmStop } from '../../../components/house-screen';
import { KioskScreen, kioskText, KioskWaiting } from '../../../components/kiosk';
import { Sheets } from '../../../components/sheets';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { readPages, type Sheets as Pages } from '../../../lib/editions';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';
import { useWaiting } from '../../../lib/use-waiting';

interface Counter {
  family: Family;
  edition: EditionDetail;
  sheets: Pages | undefined;
}

/** One gazette or yearbook on the counter: its pages, what was checked, and the yes. */
export default function Proof() {
  const { familyId, editionId } = useLocalSearchParams<{ familyId: string; editionId: string }>();
  const insets = useSafeAreaInsets();
  const { client } = useSession();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const [wishes, setWishes] = useState<Wishes>();
  const path = `/editions/${encodeURIComponent(editionId)}`;
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<Counter>> => {
      const [family, edition] = await Promise.all([
        api.request(`/families/${encodeURIComponent(familyId)}`, { schema: familySchema }),
        api.request(path, { schema: editionDetailSchema }),
      ]);
      if (!family.ok) return family;
      if (!edition.ok) return edition;
      const sheets = await readPages(api, edition.data);
      return { ok: true, data: { family: family.data, edition: edition.data, sheets } };
    },
    [familyId, path],
  );
  const { data, problem, load } = useLoaded(read);
  useWaiting(data ? isWaiting(data.edition) : false, load);
  if (!data) return <KioskWaiting problem={problem} retry={() => void load()} />;

  const { family, edition, sheets } = data;
  const { status } = edition;
  const open = family.status !== 'archived';
  const book = edition.publicationType === 'yearbook';
  const it = book ? 'het jaarboek' : 'de krant';
  const ready = open && mayApprove(edition);
  const canCompose = open && edition.canCompose;

  const act = async (step: string, body?: unknown, problems = editionProblems) => {
    setBusy(true);
    const options = { method: 'POST', body, schema: editionDetailSchema } as const;
    const result = await client.request(`${path}/${step}`, options);
    setRefusal(result.ok ? undefined : describeProblem(result.status, problems));
    if (result.ok) setWishes(undefined);
    // Composing again and reopening give the next version, with an id of its own.
    if (result.ok && result.data.id !== edition.id) {
      router.setParams({ editionId: result.data.id });
    } else await load();
    setBusy(false);
  };
  const compose = (body: object = {}) => void act('compose', body, composeEditionProblems);
  // The address of the PDF works for a short while, so it is asked for when it is needed.
  const openPdf = async () => {
    const fresh = await readPages(client, edition);
    if (fresh) await Linking.openURL(fresh.url);
    else setRefusal(describeProblem(undefined));
  };

  const news =
    status === 'draft'
      ? `De bladzijden zijn er nog niet. Maak ${it} op en blader erdoor.`
      : status === 'composing'
        ? 'De bladzijden worden opgemaakt. Dit duurt meestal maar even.'
        : status === 'review'
          ? `Na jouw ja verandert er niets meer aan ${it}.`
          : status === 'approved'
            ? 'Goedgekeurd. We maken nu het bestand voor de drukker.'
            : status === 'failed'
              ? editionFailureText(edition)
              : isPublished(edition)
                ? `${describeEdition(edition).label}. De hele familie kan ${it} hier lezen.`
                : describeEdition(edition).label;

  return (
    <KioskScreen
      title={editionName(edition)}
      text={`${book ? 'Een jaarboek' : 'Een krant'} voor ${edition.recipient.displayName}${
        edition.title ? `: “${edition.title}”` : ''
      }`}
      problem={refusal ?? problem}
    >
      <View style={styles.stand}>
        {sheets && (
          <Sheets
            editionId={edition.id}
            pages={sheets.pages}
            square={book}
            arrange={
              canCompose
                ? (page) =>
                    router.push({
                      pathname: '/families/[familyId]/bladzijde',
                      params: { familyId, editionId: edition.id, page },
                    })
                : undefined
            }
          />
        )}
      </View>
      <View style={[styles.counter, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.column}>
          <Text accessibilityLiveRegion="polite" style={kioskText.onGreen}>
            {news}
          </Text>
          {status === 'review' && (
            <View style={styles.checks}>
              {checkEdition(edition).map(({ good, text, messageId }) => (
                <View key={text} style={styles.check}>
                  <SvgXml xml={good ? goodSvg : lookSvg} width={28} height={28} />
                  <View style={styles.flexible}>
                    <Text style={[kioskText.body, styles.light]}>{text}</Text>
                    {messageId && (
                      <Text
                        accessibilityRole="link"
                        onPress={() =>
                          router.push({
                            pathname: '/families/[familyId]/bericht',
                            params: { familyId, messageId },
                          })
                        }
                        style={[kioskText.strong, styles.link]}
                      >
                        Bekijk het bericht
                      </Text>
                    )}
                  </View>
                </View>
              ))}
            </View>
          )}
          {ready && (
            <Action
              label={`Keur ${it} goed`}
              tone="primary"
              busy={busy}
              onPress={() => void act('approve', { updatedAt: edition.updatedAt })}
            />
          )}
          {open && edition.canRender && (
            <Action
              label="Maak het bestand opnieuw"
              tone="primary"
              busy={busy}
              onPress={() => void act('render')}
            />
          )}
          {sheets && (
            <Action label="Open als pdf" tone="secondary" onPress={() => void openPdf()} />
          )}
          {canCompose && !wishes && (
            <View style={styles.links}>
              <Action
                label={status === 'draft' ? `Maak ${it} op` : 'Opnieuw opmaken'}
                tone={ready ? 'linkOnDark' : 'lamp'}
                busy={busy}
                onPress={() => compose()}
              />
              <Action
                label={book ? 'Andere titel of hoofdstukken' : 'Andere titel'}
                tone="linkOnDark"
                onPress={() =>
                  setWishes({ title: edition.title ?? '', grouping: edition.grouping })
                }
              />
            </View>
          )}
          {canCompose && wishes && (
            <View style={styles.paper}>
              <EditionWishes book={book} value={wishes} onChange={setWishes} />
              <Action
                label="Maak zo opnieuw op"
                tone="primary"
                busy={busy}
                onPress={() =>
                  compose({ title: wishes.title.trim() || null, grouping: wishes.grouping })
                }
              />
              <Action label="Laat zo" tone="link" onPress={() => setWishes(undefined)} />
            </View>
          )}
          {open && edition.canReopen && (
            <Action
              label="Toch iets verbeteren"
              tone="linkOnDark"
              busy={busy}
              onPress={() =>
                confirmStop(
                  'Een nieuwe versie beginnen?',
                  'Ze begint met de berichten van nu. De familie leest weer mee zodra jij die goedkeurt.',
                  'Begin',
                  () => void act('reopen'),
                )
              }
            />
          )}
          {open && edition.canCancel && (
            <Action
              label={book ? 'Leg het jaarboek weg' : 'Leg de krant weg'}
              tone="linkOnDark"
              busy={busy}
              onPress={() =>
                confirmStop(
                  'Wegleggen?',
                  'Dan verdwijnt dit uit de kiosk. Jullie berichten en foto’s blijven aan de lijn hangen.',
                  'Leg weg',
                  () => void act('cancel'),
                )
              }
            />
          )}
        </View>
      </View>
    </KioskScreen>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  light: { color: colors.paper },
  stand: { minHeight: 60, paddingTop: 36, paddingBottom: 22 },
  counter: { flexGrow: 1, paddingTop: 22, backgroundColor: colors.night },
  column: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    gap: 14,
    paddingHorizontal: 20,
  },
  checks: { gap: 10 },
  check: { flexDirection: 'row', gap: 12 },
  link: { paddingVertical: 8, color: colors.lamp, textDecorationLine: 'underline' },
  links: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  paper: { gap: 18, padding: 18, backgroundColor: colors.paper },
});
