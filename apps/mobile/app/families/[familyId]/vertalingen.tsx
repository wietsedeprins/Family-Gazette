import {
  type AssistanceSettings,
  assistanceSettingsSchema,
  describeProblem,
  describeSign,
  languageName,
  localeLabels,
  messageTitle,
  toTranslate,
  type TranslatedMessage,
  translationListSchema,
  translationOverviewSchema,
  translationProblems,
} from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Action } from '../../../components/action';
import { OutsideHelp, SignLink, SignScreen, signText, SignWaiting } from '../../../components/sign';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';
import { useWaiting } from '../../../lib/use-waiting';

const PAGE = 10;

interface Wall {
  locale: string;
  rows: TranslatedMessage[];
  more: boolean;
  settings: AssistanceSettings;
}

/** A sign for every message of the family, in one language. */
export default function TranslationsScreen() {
  const params = useLocalSearchParams<{ familyId: string; locale?: string }>();
  const { familyId } = params;
  const [locale, setLocale] = useState(params.locale ?? 'fr-BE');
  const { client } = useSession();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const limit = useRef(PAGE);
  const path = `/families/${encodeURIComponent(familyId)}`;
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<Wall>> => {
      const query = new URLSearchParams({ locale, limit: String(limit.current) }).toString();
      const [page, settings] = await Promise.all([
        api.request(`${path}/translations?${query}`, { schema: translationOverviewSchema }),
        api.request(`${path}/assistance`, { schema: assistanceSettingsSchema }),
      ]);
      if (!page.ok) return page;
      if (!settings.ok) return settings;
      const { items, nextCursor } = page.data;
      const more = nextCursor !== null && limit.current < 100;
      return { ok: true, data: { locale, rows: items, more, settings: settings.data } };
    },
    [path, locale],
  );
  const { data, problem, load } = useLoaded(read);
  // An answer about the language before this one says nothing about this one.
  const wall = data?.locale === locale ? data : undefined;
  useWaiting(wall?.rows.some(({ translation }) => translation?.status === 'queued') ?? false, load);
  if (!data) return <SignWaiting problem={problem} retry={() => void load()} />;

  const missing = wall ? toTranslate(wall.rows, locale) : [];
  const translateAll = async () => {
    setBusy(true);
    setRefusal(undefined);
    for (const id of missing) {
      const result = await client.request(`/messages/${id}/translations`, {
        method: 'POST',
        body: { targetLocales: [locale] },
        schema: translationListSchema,
      });
      if (result.ok) continue;
      setRefusal(describeProblem(result.status, translationProblems));
      break;
    }
    await load();
    setBusy(false);
  };

  return (
    <SignScreen
      title={`Jullie berichten in het ${languageName(locale)}`}
      text="Software vertaalt eerst. Pas als een van jullie het bord vastschroeft, komt het in de krant."
      problem={refusal ?? problem}
    >
      <View accessibilityRole="radiogroup" accessibilityLabel="Taal" style={styles.languages}>
        {Object.entries(localeLabels).map(([value, label]) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === locale }}
            onPress={() => {
              limit.current = PAGE;
              setLocale(value);
            }}
            style={[styles.language, value === locale && styles.chosen]}
          >
            <Text style={[signText.strong, { color: colors.night }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.wall}>
        {wall?.rows.map((row) => {
          const { tone, label } = describeSign(row, locale);
          return (
            <SignLink
              key={row.message.id}
              tone={tone === 'own' ? 'blank' : tone}
              title={row.message.authorName}
              label={label}
              text={messageTitle(row.message)}
              onPress={() =>
                router.push({
                  pathname: '/families/[familyId]/bord',
                  params: { familyId, locale, messageId: row.message.id },
                })
              }
            />
          );
        })}
        {wall?.rows.length === 0 && (
          <Text style={signText.onBrick}>Er hangt nog niets aan de lijn om te vertalen.</Text>
        )}
        {wall?.settings.externalAiEnabled && missing.length > 0 && (
          <Action
            label={
              missing.length === 1
                ? 'Vertaal wat nog ontbreekt'
                : `Vertaal de ${missing.length} die nog ontbreken`
            }
            tone="secondary"
            busy={busy}
            onPress={() => void translateAll()}
          />
        )}
        {wall?.more && (
          <Action
            label="Oudere berichten"
            tone="linkOnBrick"
            onPress={() => {
              limit.current = Math.min(100, limit.current + PAGE);
              void load();
            }}
          />
        )}
      </View>
      <OutsideHelp settings={data.settings} changed={load} />
    </SignScreen>
  );
}

const styles = StyleSheet.create({
  languages: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: 6,
    paddingHorizontal: 12,
    paddingBottom: 6,
    backgroundColor: '#FFF4DF',
  },
  language: {
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderBottomWidth: 4,
    borderBottomColor: 'transparent',
  },
  chosen: { borderBottomColor: colors.night },
  wall: {
    width: '100%',
    maxWidth: 640,
    minHeight: 300,
    alignSelf: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
});
