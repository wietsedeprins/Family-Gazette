import { awningHeight, awningSvg, colors, kioskColors, pegAspectRatio, pegSvg } from '@fgos/design';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { Action } from './action';

/** Wider lobes on a tablet, and always a whole number of them. */
function Awning() {
  const { width } = useWindowDimensions();
  const stripes = 2 * Math.max(5, Math.round(width / 120));
  const height = awningHeight(width, stripes);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.awning, { marginBottom: -height * 0.3 }]}
    >
      <SvgXml xml={awningSvg(stripes, kioskColors.red)} width={width} height={height} />
    </View>
  );
}

export const Peg = () => (
  <View style={styles.peg} pointerEvents="none">
    <SvgXml xml={pegSvg} width={34 * pegAspectRatio} height={34} />
  </View>
);

/** The morning sky with the title, the awning, and the green of the kiosk below it. */
export function KioskScreen(props: {
  title: string;
  text?: string | undefined;
  problem?: string | undefined;
  children?: ReactNode;
}) {
  const { title, text, problem, children } = props;
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        bounces={false}
        contentContainerStyle={styles.content}
      >
        <View style={[styles.sky, { paddingTop: insets.top + 8 }]}>
          <View style={styles.top}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Terug"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/families'))}
            >
              <Svg viewBox="0 0 44 44" width={44} height={44}>
                <Path d="M26 12L15 22l11 10" fill="none" stroke={colors.night} strokeWidth={5} />
              </Svg>
            </Pressable>
            <View style={styles.flexible}>
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              {text && <Text style={kioskText.body}>{text}</Text>}
            </View>
          </View>
        </View>
        <Awning />
        {problem && (
          <Text accessibilityRole="alert" style={styles.problem}>
            {problem}
          </Text>
        )}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** While there is nothing to show yet, or nothing may be shown. */
export function KioskWaiting({ problem, retry }: { problem: string | undefined; retry(): void }) {
  return (
    <KioskScreen title={problem ? 'De kiosk is even dicht' : 'Even kijken'} problem={problem}>
      <View style={styles.waiting}>
        {problem ? (
          <Action label="Opnieuw proberen" tone="secondary" onPress={retry} />
        ) : (
          <ActivityIndicator color={colors.paper} size="large" />
        )}
      </View>
    </KioskScreen>
  );
}

const body = { color: colors.night, fontFamily: 'NunitoSans_500Medium' } as const;
export const kioskText = StyleSheet.create({
  body: { ...body, fontSize: 17, lineHeight: 24 },
  onGreen: { ...body, color: colors.paper, fontSize: 18, lineHeight: 26 },
  strong: { ...body, fontFamily: 'NunitoSans_800ExtraBold', fontSize: 16, lineHeight: 21 },
  heading: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 24,
    lineHeight: 29,
  },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.door },
  flexible: { flex: 1 },
  content: { flexGrow: 1 },
  sky: { paddingBottom: 14, backgroundColor: colors.apricot },
  top: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingLeft: 8,
    paddingRight: 20,
  },
  title: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 30,
    lineHeight: 36,
  },
  awning: { zIndex: 1 },
  peg: { position: 'absolute', zIndex: 1, top: -20, alignSelf: 'center' },
  problem: {
    marginTop: 26,
    padding: 14,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 16,
    lineHeight: 21,
  },
  waiting: { padding: 24, paddingTop: 60 },
});
