import {
  colors,
  roofAspectRatio,
  roofSvg,
  windowAspectRatio,
  windowState,
  windowSvgs,
} from '@fgos/design';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Action } from './action';
import { pavement } from './street-screen';

const ROOF = 96;

/** A window of the building. What it says is always written beside it too. */
export function Pane(props: { families?: number; waiting?: boolean; width: number }) {
  const { families = 0, waiting = false, width } = props;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <SvgXml
        xml={windowSvgs[windowState(families, waiting)]}
        width={width}
        height={width / windowAspectRatio}
      />
    </View>
  );
}

/** The gable with the clock. On a phone the sides of the building fall off the drawing. */
export function Roof() {
  const width = ROOF * roofAspectRatio;
  return (
    <View style={styles.roof} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={{ marginLeft: -width * 0.2 }}>
        <SvgXml xml={roofSvg} width={width} height={ROOF} />
      </View>
    </View>
  );
}

/** Daylight or brick on top, and what you can do below the pavement. */
export function HouseScreen(props: {
  title: string;
  text?: string | undefined;
  /** `noon` shows the building from outside, `brick` is right in front of a window. */
  front: 'noon' | 'brick';
  drawing?: ReactNode;
  below?: 'paper' | 'night';
  children?: ReactNode;
}) {
  const { title, text, front, drawing, below = 'paper', children } = props;
  const insets = useSafeAreaInsets();
  const ink = { color: front === 'brick' ? colors.paper : colors.night };
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors[below] }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
        <View
          style={[styles.front, { paddingTop: insets.top + 12, backgroundColor: colors[front] }]}
        >
          {front === 'noon' && <View style={[styles.sun, { top: insets.top + 56 }]} />}
          <View style={styles.column}>
            <View style={styles.top}>
              <Text style={[styles.logo, ink]}>Family Gazette</Text>
              {router.canGoBack() && (
                <Action
                  label="Terug"
                  tone={front === 'brick' ? 'linkOnBrick' : 'link'}
                  onPress={() => router.back()}
                />
              )}
            </View>
            <Text accessibilityRole="header" style={[styles.title, ink]}>
              {title}
            </Text>
            {text && <Text style={[styles.text, ink]}>{text}</Text>}
          </View>
          {drawing}
        </View>
        <View style={[styles.column, styles.below, { paddingBottom: insets.bottom + 32 }]}>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** While a screen has nothing to show yet, or may not show it. */
export function HouseWaiting({ problem, retry }: { problem?: string | undefined; retry(): void }) {
  return (
    <HouseScreen title={problem ? 'Het licht is even uit' : 'Even kijken'} front="brick">
      {problem ? (
        <>
          <Text accessibilityRole="alert" style={houseText.dark}>
            {problem}
          </Text>
          <Action label="Opnieuw proberen" tone="primary" onPress={retry} />
        </>
      ) : (
        <ActivityIndicator color={colors.night} size="large" />
      )}
    </HouseScreen>
  );
}

/** Asks once more before something stops. */
export function confirmStop(question: string, text: string, stop: string, onStop: () => void) {
  Alert.alert(question, text, [
    { text: 'Laat zo', style: 'cancel' },
    { text: stop, style: 'destructive', onPress: onStop },
  ]);
}

const body = { fontFamily: 'NunitoSans_500Medium', fontSize: 17, lineHeight: 24 } as const;
export const houseText = StyleSheet.create({
  dark: { ...body, color: colors.night },
  light: { ...body, color: colors.paper },
  strong: { fontFamily: 'NunitoSans_800ExtraBold' },
  heading: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 26,
    lineHeight: 31,
  },
  name: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 21,
    lineHeight: 25,
  },
  onDark: { color: colors.paper },
  notice: {
    ...body,
    padding: 12,
    backgroundColor: colors.door,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
  },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  front: { overflow: 'hidden', borderBottomWidth: 12, borderBottomColor: pavement },
  sun: {
    position: 'absolute',
    right: 20,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: colors.lamp,
  },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20 },
  top: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logo: { fontFamily: 'Caprasimo_400Regular', fontSize: 23 },
  title: { marginTop: 8, fontFamily: 'Caprasimo_400Regular', fontSize: 36, lineHeight: 41 },
  text: { ...body, marginTop: 6, fontSize: 18, lineHeight: 26 },
  roof: { height: ROOF, overflow: 'hidden', marginTop: 12 },
  below: { gap: 16, paddingTop: 24 },
});
