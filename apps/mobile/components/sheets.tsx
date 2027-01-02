import { colors, kioskColors } from '@fgos/design';
import { Image } from 'expo-image';
import { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Action } from './action';
import { kioskText, Peg } from './kiosk';

interface Props {
  editionId: string;
  pages: readonly { number: number; url: string; canArrange?: boolean }[];
  /** A yearbook is square, a gazette is A4. */
  square: boolean;
  /** For who may hang a page in another way. */
  arrange?: ((page: number) => void) | undefined;
}

const GAP = 18;

/** The pages on their pegs, to swipe through. One that is tapped opens large enough to read. */
export function Sheets({ editionId, pages, square, arrange }: Props) {
  const { width: screen } = useWindowDimensions();
  const [at, setAt] = useState<number>();
  const [passed, setPassed] = useState(0);
  const width = Math.min(screen * 0.744, 420);
  const ratio = square ? 1 : 210 / 297;
  return (
    <View>
      <FlatList
        horizontal
        data={pages}
        keyExtractor={({ number }) => String(number)}
        initialNumToRender={2}
        windowSize={5}
        getItemLayout={(_, index) => ({
          length: width + GAP,
          offset: 20 + index * (width + GAP),
          index,
        })}
        snapToInterval={width + GAP}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={64}
        onScroll={({ nativeEvent }) => {
          const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
          const end = contentOffset.x + layoutMeasurement.width >= contentSize.width - 4;
          setPassed(end ? pages.length - 1 : Math.round(contentOffset.x / (width + GAP)));
        }}
        contentContainerStyle={styles.row}
        renderItem={({ item, index }) => (
          <View style={{ width, marginRight: GAP }}>
            <Peg />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Bladzijde ${item.number}, toon groot`}
              onPress={() => setAt(index)}
            >
              <Image
                source={{ uri: item.url, cacheKey: `${editionId}-${item.number}` }}
                contentFit="cover"
                style={[styles.sheet, { aspectRatio: ratio }]}
              />
            </Pressable>
            {arrange && item.canArrange && (
              <Action
                label="Wissel de indeling"
                tone="linkOnDark"
                onPress={() => arrange(item.number)}
              />
            )}
          </View>
        )}
      />
      <Text style={[kioskText.strong, styles.count]}>
        Bladzijde {Math.min(passed + 1, pages.length)} van {pages.length}. Tik om te lezen.
      </Text>
      {at !== undefined && (
        <Large
          editionId={editionId}
          pages={pages}
          ratio={ratio}
          at={at}
          turn={setAt}
          close={() => setAt(undefined)}
        />
      )}
    </View>
  );
}

/** One page on the whole screen, twice as wide as a phone. */
export function Large(props: {
  editionId: string;
  pages: Props['pages'];
  ratio: number;
  at: number;
  turn: (at: number) => void;
  close: () => void;
}) {
  const { editionId, pages, ratio, at, turn, close } = props;
  const { width: screen } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Twice as wide as a phone, so the smallest letters of the paper can be read.
  const width = Math.max(screen, 800);
  const page = pages[at];
  if (!page) return null;
  return (
    <Modal animationType="fade" onRequestClose={close}>
      <View
        accessibilityViewIsModal
        style={[styles.large, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      >
        <View style={styles.turn}>
          <Text accessibilityLiveRegion="polite" style={[kioskText.strong, styles.light]}>
            Bladzijde {page.number} van {pages.length}
          </Text>
          <Action label="Sluiten" tone="linkOnDark" onPress={close} />
        </View>
        {/* Two inside each other, because Android scrolls in one direction at a time. */}
        <ScrollView key={page.number} style={styles.flexible}>
          <ScrollView horizontal>
            <Image
              accessibilityLabel={`Bladzijde ${page.number}`}
              source={{ uri: page.url, cacheKey: `${editionId}-${page.number}` }}
              contentFit="cover"
              style={{ width, aspectRatio: ratio, backgroundColor: kioskColors.cream }}
            />
          </ScrollView>
        </ScrollView>
        <View style={styles.turn}>
          {at > 0 ? (
            <Action label="Vorige" tone="secondary" onPress={() => turn(at - 1)} />
          ) : (
            <View />
          )}
          {at < pages.length - 1 && (
            <Action label="Volgende" tone="secondary" onPress={() => turn(at + 1)} />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flexible: { flex: 1 },
  light: { color: colors.paper },
  row: { paddingLeft: 20, paddingRight: 20 - GAP, paddingTop: 24 },
  sheet: { width: '100%', backgroundColor: kioskColors.cream },
  count: { marginTop: 14, color: colors.paper, textAlign: 'center' },
  large: { flex: 1, backgroundColor: colors.night },
  turn: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
});
