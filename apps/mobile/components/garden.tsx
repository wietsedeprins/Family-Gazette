import {
  colors,
  gardenColors,
  packetAspectRatio,
  packetSvg,
  plantAboveGround,
  plantAspectRatio,
  type Plant,
  plantSvgs,
} from '@fgos/design';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Back } from './platform';

const PLANT = 300;
const GRASS = 18;
const PACKET = 212;

const Problem = ({ text }: { text: string | undefined }) =>
  text && (
    <Text accessibilityRole="alert" style={styles.problem}>
      {text}
    </Text>
  );

/** One plant between the sky and the soil, with everything about it written below. */
export function GardenScreen(props: {
  title: string;
  text?: string | undefined;
  plant: Plant;
  problem?: string | undefined;
  children?: ReactNode;
}) {
  const { title, text, plant, problem, children } = props;
  const insets = useSafeAreaInsets();
  const above = PLANT * plantAboveGround;
  return (
    <View style={[styles.screen, { backgroundColor: gardenColors.soil }]}>
      <ScrollView bounces={false} contentContainerStyle={styles.content}>
        <View style={[styles.sky, { paddingTop: insets.top + 8 }]}>
          <View style={styles.top}>
            <Back color={colors.night} />
            <View style={styles.flexible}>
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              {text && <Text style={gardenText.onSky}>{text}</Text>}
            </View>
          </View>
        </View>
        <Problem text={problem} />
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={styles.plant}
        >
          <View
            style={[styles.behind, { height: above - GRASS, backgroundColor: gardenColors.sky }]}
          />
          <View style={[styles.behind, styles.grass, { top: above - GRASS }]} />
          <View>
            <SvgXml xml={plantSvgs[plant]} width={PLANT * plantAspectRatio} height={PLANT} />
          </View>
        </View>
        <View style={[styles.column, styles.soil, { paddingBottom: insets.bottom + 26 }]}>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

/** A packet of seeds on the grass, above a cream sheet. */
export function PacketScreen(props: {
  title: string;
  text: string;
  /** What is written on the packet. */
  label: string;
  children: ReactNode;
}) {
  const { title, text, label, children } = props;
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { backgroundColor: gardenColors.grass }]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        bounces={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      >
        <View style={styles.top}>
          <Back color={colors.paper} />
          <View style={styles.flexible}>
            <Text accessibilityRole="header" style={[styles.title, styles.light]}>
              {title}
            </Text>
            <Text style={styles.onGrass}>{text}</Text>
          </View>
        </View>
        <View style={styles.packet}>
          <SvgXml xml={packetSvg} width={PACKET} height={PACKET / packetAspectRatio} />
          <View style={styles.words}>
            <Text style={styles.name}>Familienieuws</Text>
            <Text style={styles.label}>{label}</Text>
          </View>
        </View>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.column}>{children}</View>
        </View>
      </ScrollView>
    </View>
  );
}

const body = { fontFamily: 'NunitoSans_500Medium', fontSize: 17, lineHeight: 24 } as const;
const strong = { fontFamily: 'NunitoSans_800ExtraBold', fontSize: 17, lineHeight: 24 } as const;
export const gardenText = StyleSheet.create({
  onSky: { ...body, color: colors.night },
  body: { ...body, color: colors.paper },
  strong: { ...strong, color: colors.paper },
  heading: {
    color: colors.lamp,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 24,
    lineHeight: 30,
  },
  dark: { ...body, color: colors.night },
  darkStrong: { ...strong, color: colors.night },
  letter: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 20,
    lineHeight: 27,
  },
  problem: { ...strong, padding: 12, backgroundColor: colors.mailbox, color: colors.paper },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flexible: { flex: 1 },
  content: { flexGrow: 1 },
  sky: { paddingBottom: 14, backgroundColor: gardenColors.sky },
  top: { flexDirection: 'row', gap: 6, paddingLeft: 8, paddingRight: 20 },
  title: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 31,
    lineHeight: 37,
  },
  light: { color: colors.paper },
  // White on the grass is only readable when it is large and bold.
  onGrass: {
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 19,
    lineHeight: 26,
  },
  problem: {
    padding: 14,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 16,
    lineHeight: 21,
  },
  plant: { alignItems: 'center' },
  behind: { position: 'absolute', top: 0, right: 0, left: 0 },
  grass: { height: GRASS, backgroundColor: gardenColors.grass },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 14 },
  soil: { paddingHorizontal: 20, paddingTop: 4 },
  packet: {
    width: PACKET,
    alignSelf: 'center',
    marginVertical: 26,
    transform: [{ rotate: '-4deg' }],
  },
  words: { position: 'absolute', top: '78.5%', right: 0, left: 0, alignItems: 'center' },
  name: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 22,
    lineHeight: 26,
  },
  label: {
    color: colors.night,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 13,
    lineHeight: 17,
  },
  sheet: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 22,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    backgroundColor: gardenColors.paper,
  },
});
