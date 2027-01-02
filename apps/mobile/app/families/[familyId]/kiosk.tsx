import {
  describeEdition,
  type Edition,
  editionName,
  editionPageSchema,
  type Family,
  familySchema,
  isPublished,
  isWaiting,
} from '@fgos/contracts';
import { colors, kioskAspectRatio, kioskColors, kioskSvg } from '@fgos/design';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Action } from '../../../components/action';
import { KioskScreen, kioskText, KioskWaiting, Peg } from '../../../components/kiosk';
import type { ApiClient, ApiResult } from '../../../lib/api-client';
import { useLoaded } from '../../../lib/use-loaded';
import { useWaiting } from '../../../lib/use-waiting';

const STEP = 20;

interface Stand {
  family: Family;
  editions: readonly Edition[];
  more: boolean;
}

/** Every gazette and yearbook of the family, or of one person, on pegs below the awning. */
export default function KioskOfFamily() {
  const { familyId, recipientId, name } = useLocalSearchParams<{
    familyId: string;
    recipientId?: string;
    name?: string;
  }>();
  const insets = useSafeAreaInsets();
  const [count, setCount] = useState(STEP);
  const path = `/families/${encodeURIComponent(familyId)}`;
  const read = useCallback(
    async (api: ApiClient): Promise<ApiResult<Stand>> => {
      const query = new URLSearchParams({
        limit: String(count),
        ...(recipientId && { recipientId }),
      }).toString();
      const [family, editions] = await Promise.all([
        api.request(path, { schema: familySchema }),
        api.request(`${path}/editions?${query}`, { schema: editionPageSchema }),
      ]);
      if (!family.ok) return family;
      if (!editions.ok) return editions;
      const { items, nextCursor } = editions.data;
      return {
        ok: true,
        data: { family: family.data, editions: items, more: nextCursor !== null },
      };
    },
    [path, recipientId, count],
  );
  const { data, problem, load } = useLoaded(read);
  useWaiting(data?.editions.some(isWaiting) ?? false, load);
  if (!data) return <KioskWaiting problem={problem} retry={() => void load()} />;

  const { family, editions, more } = data;
  const makes =
    (family.role === 'family_admin' || family.role === 'editor') && family.status !== 'archived';
  const make = (type: 'gazette' | 'yearbook') =>
    router.push({
      pathname: '/families/[familyId]/nieuwe-krant',
      params: { familyId, type, ...(recipientId && { recipientId }) },
    });

  return (
    <KioskScreen
      title={name ? `De gazetten van ${name}` : `De kiosk van ${family.name}`}
      problem={problem}
    >
      <View style={[styles.column, { paddingBottom: insets.bottom + 28 }]}>
        {makes && (
          <View style={styles.make}>
            <Action label="Nieuwe krant" tone="primary" onPress={() => make('gazette')} />
            <Action label="Jaarboek maken" tone="secondary" onPress={() => make('yearbook')} />
          </View>
        )}
        {editions.length === 0 ? (
          <View style={styles.empty}>
            <View accessible={false} importantForAccessibility="no-hide-descendants">
              <SvgXml
                xml={kioskSvg(kioskColors.night)}
                width={200}
                height={200 / kioskAspectRatio}
              />
            </View>
            <Text style={[kioskText.onGreen, styles.centred]}>
              {makes
                ? 'De kiosk gaat net open. Maak een eerste krant van wat er aan de waslijn hangt.'
                : 'De kiosk gaat net open. Zodra een krant is goedgekeurd, hangt ze hier.'}
            </Text>
          </View>
        ) : (
          <View style={styles.rail}>
            {editions.map((edition) => (
              <Hanging key={edition.id} edition={edition} withName={!recipientId} />
            ))}
          </View>
        )}
        {more && (
          <Action
            label="Oudere kranten"
            tone="linkOnDark"
            onPress={() => setCount(Math.min(100, count + STEP))}
          />
        )}
      </View>
    </KioskScreen>
  );
}

/** One edition on its peg. Yellow waits for a person. */
function Hanging({ edition, withName }: { edition: Edition; withName: boolean }) {
  const { width: screen } = useWindowDimensions();
  const width = (Math.min(screen, 600) - 40 - 18) / 2;
  const { id, familyId, coverUrl, publicationType, recipient } = edition;
  const { tone, label } = describeEdition(edition);
  return (
    <View style={{ width }}>
      <View style={[styles.bar, { width: 3 * screen, left: -screen }]} />
      <Peg />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${editionName(edition)}, voor ${recipient.displayName}. ${label}`}
        onPress={() =>
          router.push({
            pathname: isPublished(edition)
              ? '/families/[familyId]/lezen'
              : '/families/[familyId]/proef',
            params: { familyId, editionId: id },
          })
        }
        style={({ pressed }) => [
          styles.card,
          tone === 'you' && { backgroundColor: colors.lamp },
          pressed && { opacity: 0.85 },
        ]}
      >
        <View
          style={[styles.cover, { aspectRatio: publicationType === 'yearbook' ? 1 : 210 / 297 }]}
        >
          {coverUrl && (
            <Image
              source={{ uri: coverUrl, cacheKey: `${id}-1` }}
              contentFit="cover"
              style={styles.flexible}
            />
          )}
        </View>
        <View style={styles.label}>
          <Text style={[kioskText.heading, styles.name]}>{editionName(edition)}</Text>
          {withName && (
            <Text style={[kioskText.body, styles.centred]}>{recipient.displayName}</Text>
          )}
          <Text
            style={[
              kioskText.strong,
              styles.centred,
              tone === 'done' && { color: '#246353' },
              tone === 'wrong' && { color: '#B01F23' },
            ]}
          >
            {label}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  centred: { textAlign: 'center' },
  column: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    gap: 26,
    paddingHorizontal: 20,
    paddingTop: 46,
  },
  make: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  rail: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 38, marginTop: 14 },
  bar: { position: 'absolute', top: -8, height: 6, backgroundColor: colors.night },
  card: { flexGrow: 1, gap: 10, padding: 12, backgroundColor: colors.paper },
  cover: { width: '100%', backgroundColor: kioskColors.cream },
  label: { marginTop: 'auto', alignItems: 'center' },
  name: { fontSize: 19, lineHeight: 23, textAlign: 'center' },
  empty: { alignItems: 'center', gap: 20, paddingTop: 10 },
});
