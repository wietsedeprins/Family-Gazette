import type { CalendarLeaf } from '@fgos/contracts';
import {
  calendarAspectRatio,
  calendarLines,
  calendarSvg,
  colors,
  leafAspectRatio,
  leafSvgs,
  tornEdgeSvg,
} from '@fgos/design';
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Back } from './platform';

const hidden = { accessible: false, importantForAccessibility: 'no-hide-descendants' } as const;

/** The pad with one day on it. Decoration: the text next to it says the same. */
export function Calendar(props: { width: number; head: string; number: string; foot: string }) {
  const { width, head, number, foot } = props;
  const height = width / calendarAspectRatio;
  const line = (middle: number, size: number) => ({
    top: middle * height - size * 0.65,
    fontSize: size,
    lineHeight: size * 1.3,
  });
  return (
    <View {...hidden} aria-hidden style={{ width, height }}>
      <SvgXml xml={calendarSvg} width={width} height={height} />
      <Text
        allowFontScaling={false}
        style={[styles.line, styles.head, line(calendarLines.head, width * 0.125)]}
      >
        {head}
      </Text>
      <Text
        allowFontScaling={false}
        style={[styles.line, styles.number, line(calendarLines.number, width * 0.54)]}
      >
        {number}
      </Text>
      <Text
        allowFontScaling={false}
        style={[styles.line, styles.foot, line(calendarLines.foot, width * 0.086)]}
      >
        {foot}
      </Text>
    </View>
  );
}

const GAP = 6;
const A_WEEK = 7;
/** Two rows of seven. The days of the past are torn off. */
export function Leaves({ leaves }: { leaves: CalendarLeaf[] }) {
  const [space, setSpace] = useState(0);
  const width = Math.floor((space - GAP * (A_WEEK - 1)) / A_WEEK);
  return (
    <View
      {...hidden}
      aria-hidden
      onLayout={({ nativeEvent }) => setSpace(nativeEvent.layout.width)}
      style={styles.leaves}
    >
      {width > 0 &&
        leaves.map(({ date, number, torn }) => (
          <View key={date} style={{ width, height: width / leafAspectRatio }}>
            <SvgXml
              xml={torn ? leafSvgs.torn : leafSvgs.whole}
              width={width}
              height={width / leafAspectRatio}
            />
            {!torn && (
              <Text
                allowFontScaling={false}
                style={[
                  styles.line,
                  styles.number,
                  { bottom: width * 0.1, fontSize: width * 0.46, lineHeight: width * 0.6 },
                ]}
              >
                {number}
              </Text>
            )}
          </View>
        ))}
    </View>
  );
}

const TOOTH = 20;
/** White paper that was torn from the pad. */
export function TornPaper({ children }: { children: ReactNode }) {
  const [space, setSpace] = useState(0);
  return (
    <View onLayout={({ nativeEvent }) => setSpace(nativeEvent.layout.width)}>
      <View {...hidden} style={styles.edge}>
        {Array.from({ length: Math.ceil(space / TOOTH) }, (_, at) => (
          <SvgXml key={at} xml={tornEdgeSvg} width={TOOTH} height={TOOTH / 2} />
        ))}
      </View>
      <View style={styles.paper}>{children}</View>
    </View>
  );
}

/** The wall that the calendar hangs on. `below` stands on the floor of the screen. */
export function CalendarScreen(props: {
  title: string;
  text?: string | undefined;
  done?: boolean;
  below?: ReactNode;
  children: ReactNode;
}) {
  const { title, text, done = false, below, children } = props;
  const insets = useSafeAreaInsets();
  const ink = { color: done ? colors.paper : colors.night };
  return (
    <View style={[styles.screen, done && styles.done]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        bounces={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      >
        <View style={styles.top}>
          <Back color={ink.color} />
          <Text accessibilityRole="header" style={[styles.title, ink]}>
            {title}
          </Text>
        </View>
        <View style={[styles.column, styles.main, !below && { paddingBottom: insets.bottom + 24 }]}>
          {text && <Text style={[calendarText.body, ink]}>{text}</Text>}
          {children}
        </View>
        {below && (
          <View style={[styles.below, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.column}>{below}</View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

export const calendarText = StyleSheet.create({
  heading: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 24,
    lineHeight: 29,
  },
  body: { color: colors.night, fontFamily: 'NunitoSans_500Medium', fontSize: 17, lineHeight: 24 },
  strong: {
    color: colors.night,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 17,
    lineHeight: 24,
  },
  problem: {
    padding: 12,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 17,
    lineHeight: 24,
  },
});

const styles = StyleSheet.create({
  line: { position: 'absolute', left: 0, right: 0, textAlign: 'center' },
  head: { color: colors.paper, fontFamily: 'Caprasimo_400Regular' },
  number: { color: colors.night, fontFamily: 'Caprasimo_400Regular' },
  foot: { color: colors.mailbox, fontFamily: 'NunitoSans_800ExtraBold' },
  leaves: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  // Over the paper by one point, or a hair of the wall shows between the two.
  edge: { height: TOOTH / 2, marginBottom: -1, flexDirection: 'row', overflow: 'hidden' },
  paper: { gap: 12, padding: 18, paddingTop: 14, backgroundColor: colors.paper },
  screen: { flex: 1, backgroundColor: colors.dawn },
  done: { backgroundColor: colors.mailbox },
  content: { flexGrow: 1 },
  top: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 20 },
  title: { flex: 1, fontFamily: 'Caprasimo_400Regular', fontSize: 33, lineHeight: 39 },
  main: { flexGrow: 1, paddingTop: 8, paddingBottom: 28 },
  column: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    gap: 16,
    paddingHorizontal: 20,
  },
  below: { paddingTop: 24, backgroundColor: colors.apricot },
});
