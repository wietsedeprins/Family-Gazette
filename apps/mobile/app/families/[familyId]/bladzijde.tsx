import {
  arrangementNames,
  arrangementText,
  arrangePageProblems,
  describeProblem,
  type EditionDetail,
  editionDetailSchema,
  type EditionPageArrangements,
  editionPageArrangementsSchema,
  type PageArrangement,
  wholePhotosText,
} from '@fgos/contracts';
import { colors, goodLampSvg, wallpaperSvg } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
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
import Svg, { Path, SvgXml } from 'react-native-svg';
import { Action } from '../../../components/action';
import { kioskText } from '../../../components/kiosk';
import { Sketch } from '../../../components/sketch';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { useSession } from '../../../lib/session';
import { useLoaded } from '../../../lib/use-loaded';

interface Hanging {
  edition: EditionDetail;
  page: EditionPageArrangements;
}

/** One page on the wall, and every other way in which it can hang. */
export default function PageOnTheWall() {
  const params = useLocalSearchParams<{ familyId: string; editionId: string; page: string }>();
  const { familyId, editionId, page: number } = params;
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { client } = useSession();
  const [picked, setPicked] = useState<PageArrangement>();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const path = `/editions/${encodeURIComponent(editionId)}`;
  const pagePath = `${path}/pages/${encodeURIComponent(number)}`;
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<Hanging>> => {
      const [edition, page] = await Promise.all([
        api.request(path, { schema: editionDetailSchema }),
        api.request(`${pagePath}/arrangements`, { schema: editionPageArrangementsSchema }),
      ]);
      if (!edition.ok) return edition;
      if (!page.ok) return page;
      return { ok: true, data: { edition: edition.data, page: page.data } };
    },
    [path, pagePath],
  );
  const { data, problem, load } = useLoaded(read);
  const page = data?.page;
  const shown =
    page?.options.find(({ arrangement }) => arrangement === (picked ?? page.arrangement)) ??
    page?.options[0];
  const whole = page && wholePhotosText(page.photoCount);
  const wrong = refusal ?? problem;

  const hang = async (arrangement: PageArrangement | null) => {
    if (!data) return;
    setBusy(true);
    setRefusal(undefined);
    const result = await client.request(`${pagePath}/arrangement`, {
      method: 'PUT',
      body: { arrangement, updatedAt: data.edition.updatedAt },
      schema: editionDetailSchema,
    });
    setBusy(false);
    if (!result.ok) return setRefusal(describeProblem(result.status, arrangePageProblems));
    // The pages are made again as the next version, with an id of its own.
    router.dismissTo({
      pathname: '/families/[familyId]/proef',
      params: { familyId, editionId: result.data.id },
    });
  };

  const column = Math.min(window.width, 600) - 40;
  const framed = Math.min(column - 60, 380);
  const perRow = Math.min(3, Math.max(2, page?.options.length ?? 2));
  const card = Math.min((column - 12 * (perRow - 1)) / perRow, 180);
  return (
    <View style={styles.wall}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <SvgXml
          xml={wallpaperSvg('green', Math.ceil(window.width / 64))}
          width="100%"
          height="100%"
        />
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.top}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Terug naar de proef"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/families'))}
          >
            <Svg viewBox="0 0 44 44" width={44} height={44}>
              <Path d="M26 12L15 22l11 10" fill="none" stroke={colors.paper} strokeWidth={5} />
            </Svg>
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>
            {page ? `Bladzijde ${page.page} van ${page.pageCount}` : `Bladzijde ${number}`}
          </Text>
        </View>
        {page && shown && (
          <>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Bladzijde ${page.page}, ${arrangementNames[shown.arrangement]}`}
              style={styles.frame}
            >
              <Sketch sketch={shown.sketch} page={page} width={framed} />
            </View>
            {whole && (
              <View style={styles.whole}>
                <SvgXml xml={goodLampSvg} width={28} height={28} />
                <Text style={[kioskText.onGreen, styles.shrink]}>{whole}</Text>
              </View>
            )}
            <Text style={[kioskText.onGreen, styles.centred]}>{arrangementText(page)}</Text>
            {page.options.length > 1 && (
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel={`Indeling van bladzijde ${page.page}`}
                style={styles.options}
              >
                {page.options.map(({ arrangement, sketch }) => {
                  const checked = arrangement === shown.arrangement;
                  return (
                    <Pressable
                      key={arrangement}
                      accessibilityRole="radio"
                      accessibilityLabel={arrangementNames[arrangement]}
                      accessibilityState={{ checked, disabled: busy }}
                      disabled={busy}
                      onPress={() => setPicked(arrangement)}
                      style={[styles.option, { width: card }, checked && styles.chosen]}
                    >
                      <Sketch sketch={sketch} page={page} width={card - 16} />
                      <Text style={[kioskText.strong, styles.centred]}>
                        {arrangementNames[arrangement]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}
        {wrong && (
          <Text accessibilityRole="alert" style={styles.problem}>
            {wrong}
          </Text>
        )}
        {page && page.options.length > 1 && shown && (
          <View style={styles.actions}>
            <Action
              label="Zo is het goed"
              tone="lamp"
              busy={busy}
              onPress={() => void hang(shown.arrangement)}
            />
            {!busy && (
              <Action
                label="Laat de krant kiezen"
                tone="linkOnDark"
                onPress={() => void hang(null)}
              />
            )}
          </View>
        )}
        {!page &&
          (problem ? (
            <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
          ) : (
            <ActivityIndicator color={colors.paper} size="large" />
          ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { flex: 1, backgroundColor: colors.door },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    gap: 18,
    paddingHorizontal: 20,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: -12 },
  title: {
    flex: 1,
    color: colors.paper,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 28,
    lineHeight: 34,
  },
  frame: {
    alignSelf: 'center',
    padding: 8,
    borderWidth: 8,
    borderColor: colors.night,
    backgroundColor: colors.paper,
  },
  whole: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  shrink: { flexShrink: 1 },
  centred: { textAlign: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  option: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: colors.paper,
  },
  chosen: { backgroundColor: colors.lamp },
  actions: { gap: 4 },
  problem: {
    padding: 14,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 16,
    lineHeight: 21,
  },
});
