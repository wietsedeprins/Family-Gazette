import {
  awningHeight,
  awningSvg,
  bakeryColors,
  cakeAspectRatio,
  cakeIcings,
  cakeSvg,
  candlesFor,
  colors,
} from '@fgos/design';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Back } from './platform';

const STRIPE = 46;

/** The shop under its awning. What is ordered stands on the counter along the bottom. */
export function BakeryScreen(props: {
  title: string;
  text?: string | undefined;
  counter?: ReactNode;
  children?: ReactNode;
}) {
  const { title, text, counter, children } = props;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const stripes = 2 * Math.max(1, Math.round(width / STRIPE / 2));
  return (
    <View style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[
          styles.content,
          { paddingBottom: counter ? 28 : insets.bottom + 28 },
        ]}
      >
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={{
            paddingTop: insets.top,
            backgroundColor: insets.top > 0 ? colors.mailbox : undefined,
          }}
        >
          <SvgXml
            xml={awningSvg(stripes, colors.mailbox)}
            width={width}
            height={awningHeight(width, stripes)}
          />
        </View>
        <View style={styles.top}>
          <Back color={colors.night} />
          <View style={styles.flexible}>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            {text && <Text style={bakeryText.body}>{text}</Text>}
          </View>
        </View>
        <View style={styles.column}>{children}</View>
      </ScrollView>
      {counter && (
        <View style={[styles.counter, { paddingBottom: insets.bottom + 14 }]}>
          <View style={styles.column}>{counter}</View>
        </View>
      )}
    </View>
  );
}

/** With as many candles as the age, and another colour for the next one. */
export function Cake({ age, index, size }: { age: number | null; index: number; size: number }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <SvgXml
        xml={cakeSvg(candlesFor(age), cakeIcings[index % cakeIcings.length])}
        width={size}
        height={size / cakeAspectRatio}
      />
    </View>
  );
}

const body = {
  color: colors.night,
  fontFamily: 'NunitoSans_500Medium',
  fontSize: 17,
  lineHeight: 24,
} as const;
export const bakeryText = StyleSheet.create({
  body,
  strong: { ...body, fontFamily: 'NunitoSans_800ExtraBold' },
  heading: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 23,
    lineHeight: 28,
  },
  problem: {
    ...body,
    padding: 14,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
  },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.dawn },
  flexible: { flex: 1 },
  content: { flexGrow: 1, gap: 18 },
  top: { flexDirection: 'row', gap: 6, paddingLeft: 8, paddingRight: 20 },
  title: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 33,
    lineHeight: 39,
  },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 16, paddingHorizontal: 20 },
  counter: {
    paddingTop: 14,
    borderTopWidth: 10,
    borderTopColor: bakeryColors.crust,
    backgroundColor: bakeryColors.counter,
  },
});
