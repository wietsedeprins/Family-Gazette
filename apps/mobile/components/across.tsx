import {
  closedWindowSvg,
  colors,
  gableSvgs,
  neighbourAspectRatio,
  neighbourIndex,
  neighbourSvg,
  pavedSvg,
} from '@fgos/design';
import { router } from 'expo-router';
import { type ReactNode, useMemo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { pavement } from './street-screen';

/** How wide the two houses are, and the windows in them. */
export function useHouses() {
  const { width } = useWindowDimensions();
  const strip = width < 360 ? 62 : width < 600 ? 76 : 120;
  return { strip, pane: strip - 14, said: Math.min(width - strip - 50, 480) };
}

/** The two houses with the sky between them. What is said in it goes from window to window. */
export function AcrossScreen(props: { title: string; text?: string; children: ReactNode }) {
  const { title, text, children } = props;
  const { strip } = useHouses();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <View
        style={[styles.top, { paddingTop: insets.top + 4, minHeight: insets.top + 46 + strip }]}
      >
        <View style={[styles.gable, { left: 0 }]} {...decoration}>
          <SvgXml xml={gableSvgs.brick} width={strip} height={strip} />
        </View>
        <View style={[styles.gable, { right: 0 }]} {...decoration}>
          <SvgXml xml={gableSvgs.door} width={strip} height={strip} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Terug"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/families'))}
          style={styles.back}
        >
          <Svg viewBox="0 0 44 44" width={44} height={44}>
            <Path d="M26 12L15 22l11 10" fill="none" stroke={colors.night} strokeWidth={5} />
          </Svg>
        </Pressable>
        <View style={{ marginHorizontal: strip + 4 }}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {text && <Text style={styles.text}>{text}</Text>}
        </View>
      </View>
      <View style={styles.flexible}>
        <View style={[styles.wall, { left: 0, width: strip, backgroundColor: colors.brick }]} />
        <View style={[styles.wall, { right: 0, width: strip, backgroundColor: colors.door }]} />
        {children}
      </View>
    </View>
  );
}

const decoration = { accessible: false, importantForAccessibility: 'no-hide-descendants' } as const;

/** Someone in a window, and what they say. Who is looking sits on the right. */
export function Row(props: {
  /** Nobody is there without an author. */
  authorId?: string | undefined;
  lit?: boolean;
  mine?: boolean;
  children: ReactNode;
}) {
  const { authorId, lit = false, mine = false, children } = props;
  const { strip, pane, said } = useHouses();
  const xml = useMemo(
    () => (authorId === undefined ? closedWindowSvg : neighbourSvg(neighbourIndex(authorId), lit)),
    [authorId, lit],
  );
  return (
    <View style={[styles.row, mine && styles.mine]}>
      <View style={[styles.window, { width: strip }]} {...decoration}>
        <SvgXml xml={xml} width={pane} height={pane / neighbourAspectRatio} />
      </View>
      {authorId !== undefined && (
        <View style={[{ marginTop: pane * 0.36 }, mine && styles.mirrored]} {...decoration}>
          <Svg viewBox="0 0 20 24" width={20} height={24}>
            <Path d="M0 12L20 0v24z" fill={lit ? colors.lamp : colors.paper} />
          </Svg>
        </View>
      )}
      <View
        style={[
          { maxWidth: said },
          authorId === undefined
            ? styles.silent
            : [styles.bubble, lit && styles.lit, { minHeight: pane * 0.36 + 42 }],
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const cobbles = pavedSvg(24, 14);

/** The cobbles between the houses, with what someone can do there. */
export function Cobbles({ children }: { children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.cobbles, { paddingBottom: Math.max(insets.bottom, 14) }]}>
      <View style={styles.stones} {...decoration}>
        <SvgXml xml={cobbles} width={24 * 46} height={14 * 26} />
      </View>
      <View style={styles.cobblesInner}>{children}</View>
    </View>
  );
}

const body = { color: colors.night, fontFamily: 'NunitoSans_500Medium' } as const;
export const acrossText = StyleSheet.create({
  words: { ...body, fontSize: 17, lineHeight: 23 },
  body: { ...body, fontSize: 18, lineHeight: 26 },
  small: { ...body, fontSize: 15, lineHeight: 20 },
  strong: { color: colors.night, fontFamily: 'NunitoSans_800ExtraBold' },
  heading: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 32,
    lineHeight: 37,
  },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.noon },
  flexible: { flex: 1 },
  top: { paddingBottom: 8 },
  gable: { position: 'absolute', bottom: 0 },
  back: { width: 44, height: 44, marginBottom: -32, zIndex: 1 },
  title: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 27,
    lineHeight: 32,
    textAlign: 'center',
  },
  text: { ...body, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  wall: { position: 'absolute', top: -1, bottom: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8 },
  mine: { flexDirection: 'row-reverse' },
  mirrored: { transform: [{ scaleX: -1 }] },
  window: { alignItems: 'center' },
  bubble: {
    flexShrink: 1,
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 8,
    borderRadius: 18,
    backgroundColor: colors.paper,
  },
  lit: { backgroundColor: colors.lamp },
  silent: { flexShrink: 1, paddingHorizontal: 12, paddingVertical: 8 },
  cobbles: {
    overflow: 'hidden',
    paddingTop: 14,
    paddingHorizontal: 14,
    borderTopWidth: 12,
    borderTopColor: pavement,
    backgroundColor: '#8FA3C2',
  },
  stones: { position: 'absolute', top: 0, left: 0 },
  cobblesInner: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 10 },
});
