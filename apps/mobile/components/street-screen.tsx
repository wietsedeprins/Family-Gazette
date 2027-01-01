import { colors, houseAspectRatio, houseSvgs, plotSvg } from '@fgos/design';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Action } from './action';

export const pavement = '#FFF4DF';

/** A house of the street, or an empty plot without an index. Only decoration for a screen reader. */
export function House({ index, width }: { index?: number | undefined; width: number }) {
  const xml = (index !== undefined && houseSvgs[index]) || plotSvg;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <SvgXml xml={xml} width={width} height={width / houseAspectRatio} />
    </View>
  );
}

/** The street at sunrise on top, and what you can do there below the pavement. */
export function StreetScreen(props: {
  title: string;
  text?: string | undefined;
  /** Houses along the pavement; an undefined one is an empty plot. */
  houses?: (number | undefined)[];
  /** What stands in the street instead of a few houses. */
  street?: ReactNode;
  below?: 'paper' | 'night';
  children?: ReactNode;
}) {
  const { title, text, houses = [], street, below = 'paper', children } = props;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const houseWidth = Math.min((Math.min(width, 560) - 40 - 24) / 3, 130);
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors[below] }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={[styles.sky, { paddingTop: insets.top + 12 }]}>
          <View style={[styles.sun, { top: insets.top + 8 }]} />
          <View style={styles.column}>
            <View style={styles.top}>
              <Text style={styles.logo}>Family Gazette</Text>
              {router.canGoBack() && (
                <Action label="Terug" tone="link" onPress={() => router.back()} />
              )}
            </View>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            {text && <Text style={styles.text}>{text}</Text>}
            {street}
            {houses.length > 0 && (
              <View style={styles.houses}>
                {houses.map((house, place) => (
                  <House key={place} index={house} width={houseWidth} />
                ))}
              </View>
            )}
          </View>
        </View>
        <View style={[styles.column, styles.below, { paddingBottom: insets.bottom + 32 }]}>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  sky: {
    overflow: 'hidden',
    borderBottomWidth: 12,
    borderBottomColor: pavement,
    backgroundColor: colors.apricot,
  },
  sun: {
    position: 'absolute',
    right: 24,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: colors.lamp,
  },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20 },
  top: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logo: { color: colors.night, fontFamily: 'Caprasimo_400Regular', fontSize: 23 },
  title: {
    marginTop: 8,
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 36,
    lineHeight: 40,
  },
  text: {
    marginTop: 8,
    color: colors.night,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 18,
    lineHeight: 26,
  },
  houses: { flexDirection: 'row', gap: 12, justifyContent: 'center', marginTop: 24 },
  below: { gap: 16, paddingTop: 24 },
});
