import { describeDay, type EditionDetail, editionDetailSchema, editionName } from '@fgos/contracts';
import { colors, platformColors } from '@fgos/design';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Action } from '../../../components/action';
import { kioskText } from '../../../components/kiosk';
import { Back } from '../../../components/platform';
import { Large } from '../../../components/sheets';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { readPages, type Sheets } from '../../../lib/editions';
import { useLoaded } from '../../../lib/use-loaded';

const FRAME = 12;

interface Reading {
  edition: EditionDetail;
  sheets: Sheets | undefined;
}

/** A finished gazette behind the window of a night train. Or just its words, in large letters. */
export default function Reader() {
  const { familyId, editionId } = useLocalSearchParams<{ familyId: string; editionId: string }>();
  const insets = useSafeAreaInsets();
  const { width: screen, height } = useWindowDimensions();
  const [at, setAt] = useState(0);
  const [letters, setLetters] = useState(false);
  const [large, setLarge] = useState(false);
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<Reading>> => {
      const path = `/editions/${encodeURIComponent(editionId)}`;
      const edition = await api.request(path, { schema: editionDetailSchema });
      if (!edition.ok) return edition;
      return {
        ok: true,
        data: { edition: edition.data, sheets: await readPages(api, edition.data) },
      };
    },
    [editionId],
  );
  const { data, problem, load } = useLoaded(read);
  const pages = data?.sheets?.pages ?? [];
  const next = pages[at + 1];
  useEffect(() => {
    // Ready before it is asked for, so turning a page takes no time.
    if (next) void Image.prefetch(next.url);
  }, [next]);

  const page = pages[at];
  const { edition, sheets } = data ?? {};
  const ratio = edition?.publicationType === 'yearbook' ? 1 : 210 / 297;
  // The whole page has to fit between the title and the buttons.
  const room = height - insets.top - insets.bottom - 290;
  const width = Math.min(screen - 2 * (FRAME + 16), 560, Math.max(220, room * ratio));
  const wrong = problem ?? (data && !page ? 'De bladzijden zijn er even niet.' : undefined);
  const go = (pathname: '/families/[familyId]/perron' | '/families/[familyId]/proef') =>
    router.push({ pathname, params: { familyId, editionId } });
  const travels = edition && edition.status !== 'rendered';

  return (
    <View
      style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10 }]}
    >
      <StatusBar style="light" />
      <View style={styles.top}>
        <Back color={colors.paper} />
        <View style={styles.flexible}>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
            {edition ? (edition.title ?? editionName(edition)) : 'Even kijken'}
          </Text>
          {edition?.title && (
            <Text style={[kioskText.body, styles.light]}>{editionName(edition)}</Text>
          )}
        </View>
      </View>
      {wrong && (
        <View style={styles.middle}>
          <Text accessibilityRole="alert" style={[kioskText.strong, styles.light]}>
            {wrong}
          </Text>
          <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
        </View>
      )}
      {!wrong && !page && (
        <View style={styles.middle}>
          <ActivityIndicator color={colors.paper} size="large" />
        </View>
      )}
      {edition && page && letters && (
        <ScrollView style={styles.paper} contentContainerStyle={styles.articles}>
          {sheets?.articles.map(({ id, authorName, date, text, locale }) => (
            <View key={id} style={styles.article}>
              <Text accessibilityRole="header" style={styles.author}>
                {authorName}
              </Text>
              <Text style={kioskText.body}>{describeDay(date)}</Text>
              <Text accessibilityLanguage={locale} selectable style={styles.words}>
                {text}
              </Text>
            </View>
          ))}
        </ScrollView>
      )}
      {edition && page && !letters && (
        <>
          <View style={styles.middle}>
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel={`Bladzijde ${page.number}, toon groot`}
              onPress={() => setLarge(true)}
              style={styles.window}
            >
              <Image
                key={page.number}
                source={{ uri: page.url, cacheKey: `${editionId}-${page.number}` }}
                contentFit="cover"
                transition={120}
                style={{ width, aspectRatio: ratio, backgroundColor: platformColors.ground }}
              />
            </Pressable>
          </View>
          <View style={styles.stripe} />
          <View style={styles.row}>
            <Turn
              label="Vorige bladzijde"
              d="M26 12L15 22l11 10"
              disabled={at === 0}
              onPress={() => setAt(at - 1)}
            />
            <Text accessibilityLiveRegion="polite" style={[kioskText.strong, styles.light]}>
              Bladzijde {page.number} van {pages.length}
            </Text>
            <Turn
              label="Volgende bladzijde"
              d="M18 12l11 10-11 10"
              disabled={at === pages.length - 1}
              onPress={() => setAt(at + 1)}
            />
          </View>
        </>
      )}
      {edition && page && (
        <View style={styles.row}>
          {sheets && sheets.articles.length > 0 ? (
            <Action
              label={letters ? 'Toon de bladzijden' : 'Grote letters'}
              tone="linkOnDark"
              onPress={() => setLetters(!letters)}
            />
          ) : (
            <View />
          )}
          {(edition.canPrint || travels) && (
            <Action
              label={travels ? 'Volg de afdruk' : 'Laat afdrukken'}
              tone="lamp"
              onPress={() => go('/families/[familyId]/perron')}
            />
          )}
        </View>
      )}
      {edition && page && !letters && (
        <View style={styles.more}>
          <Action
            label={edition.canReopen ? 'Pdf of toch iets verbeteren' : 'Open als pdf'}
            tone="linkOnDark"
            onPress={() => go('/families/[familyId]/proef')}
          />
        </View>
      )}
      {large && (
        <Large
          editionId={editionId}
          pages={pages}
          ratio={ratio}
          at={at}
          turn={setAt}
          close={() => setLarge(false)}
        />
      )}
    </View>
  );
}

const Turn = (props: { label: string; d: string; disabled: boolean; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={props.label}
    accessibilityState={{ disabled: props.disabled }}
    disabled={props.disabled}
    onPress={props.onPress}
    style={({ pressed }) => [styles.turn, (pressed || props.disabled) && styles.faded]}
  >
    <Svg viewBox="0 0 44 44" width={44} height={44}>
      <Path d={props.d} fill="none" stroke={colors.night} strokeWidth={5} />
    </Svg>
  </Pressable>
);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  flexible: { flex: 1 },
  light: { color: colors.paper },
  faded: { opacity: 0.45 },
  top: { flexDirection: 'row', gap: 4, paddingLeft: 8, paddingRight: 20, paddingBottom: 12 },
  title: {
    color: colors.paper,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 28,
    lineHeight: 34,
  },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 8 },
  window: { padding: FRAME, borderRadius: 30, backgroundColor: colors.mailbox },
  stripe: { height: 10, backgroundColor: colors.mailbox },
  row: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  more: { alignSelf: 'center' },
  turn: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.lamp,
  },
  paper: { flex: 1, backgroundColor: platformColors.ground },
  articles: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  article: { padding: 20, borderBottomWidth: 3, borderBottomColor: colors.night },
  author: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 30,
    lineHeight: 36,
  },
  words: {
    marginTop: 10,
    color: colors.night,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 28,
    lineHeight: 41,
  },
});
