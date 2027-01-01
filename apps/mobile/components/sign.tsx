import {
  type AssistanceSettings,
  describeProblem,
  outsideHelp,
  outsideHelpOff,
  tenantSchema,
} from '@fgos/contracts';
import {
  colors,
  roadColor,
  screwHoleSvg,
  screwSvg,
  type SignColor,
  signColors,
} from '@fgos/design';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { useSession } from '../lib/session';
import { Action } from './action';
import { pavement } from './street-screen';

const corners = [
  { top: 6, left: 6 },
  { top: 6, right: 6 },
  { bottom: 6, left: 6 },
  { bottom: 6, right: 6 },
] as const;

/** An enamel sign. What is approved has four screws, what may still come down has one. */
export function Plate(props: {
  tone: SignColor;
  by: string;
  language?: string;
  children: ReactNode;
}) {
  const { tone, by, language, children } = props;
  const { plate, ink } = signColors[tone];
  const screws = tone === 'blue' ? 4 : tone === 'yellow' ? 1 : 0;
  return (
    <View
      accessible
      style={[styles.plate, { backgroundColor: plate }, tone === 'yellow' && styles.loose]}
    >
      <View style={[styles.edge, { borderColor: ink }]}>
        {screws > 0 &&
          corners.map((corner, index) => (
            <View key={index} style={[styles.screw, corner]}>
              <SvgXml xml={index < screws ? screwSvg : screwHoleSvg} width={14} height={14} />
            </View>
          ))}
        <Text style={[signText.strong, { color: ink }]}>{by}</Text>
        <Text accessibilityLanguage={language} style={[styles.words, { color: ink }]}>
          {children}
        </Text>
      </View>
    </View>
  );
}

/** A small sign that leads somewhere. */
export function SignLink(props: {
  tone: SignColor;
  title: string;
  label: string;
  text: string;
  onPress: () => void;
}) {
  const { tone, title, label, text, onPress } = props;
  const { plate, ink } = signColors[tone];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.link,
        { backgroundColor: plate },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={[styles.linkEdge, { borderColor: ink }]}>
        <View style={styles.linkTop}>
          <Text style={[styles.linkTitle, { color: ink }]}>{title}</Text>
          <Text style={[signText.strong, { color: ink }]}>{label}</Text>
        </View>
        <Text numberOfLines={1} style={[signText.small, { color: ink }]}>
          {text}
        </Text>
      </View>
    </Pressable>
  );
}

/** The sky with the title, and below it a wall, or the pavement. */
export function SignScreen(props: {
  title: string;
  text?: string | undefined;
  problem?: string | undefined;
  ground?: 'brick' | 'road';
  children?: ReactNode;
  /** Stays in sight at the bottom. */
  below?: ReactNode;
}) {
  const { title, text, problem, ground = 'brick', children, below } = props;
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: ground === 'brick' ? colors.brick : roadColor }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        bounces={false}
        contentContainerStyle={!below && { paddingBottom: insets.bottom }}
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
              {text && <Text style={signText.body}>{text}</Text>}
            </View>
          </View>
        </View>
        {problem && (
          <Text accessibilityRole="alert" style={styles.problem}>
            {problem}
          </Text>
        )}
        {children}
      </ScrollView>
      {below && (
        <View style={[styles.below, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={styles.column}>{below}</View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

/** While there is nothing to show yet, or nothing may be shown. */
export function SignWaiting({ problem, retry }: { problem: string | undefined; retry(): void }) {
  return (
    <SignScreen title={problem ? 'De borden zijn even weg' : 'Even kijken'} problem={problem}>
      <View style={[styles.column, styles.waiting]}>
        {problem ? (
          <Action label="Opnieuw proberen" tone="secondary" onPress={retry} />
        ) : (
          <ActivityIndicator color={colors.paper} size="large" />
        )}
      </View>
    </SignScreen>
  );
}

/** Whether software of another company may help, for the whole account. */
export function OutsideHelp({
  settings,
  changed,
}: {
  settings: AssistanceSettings;
  changed: () => Promise<void>;
}) {
  const { client } = useSession();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const { tenantId, externalAiEnabled: on, canChange } = settings;
  const change = async (externalAiEnabled: boolean) => {
    setBusy(true);
    const result = await client.request(`/tenants/${tenantId}`, {
      method: 'PATCH',
      body: { externalAiEnabled },
      schema: tenantSchema,
    });
    setProblem(result.ok ? undefined : describeProblem(result.status));
    await changed();
    setBusy(false);
  };
  return (
    <View style={styles.road}>
      <View style={[styles.column, styles.help]}>
        <View style={styles.helpTop}>
          <Text accessibilityRole="header" style={[signText.heading, styles.flexible]}>
            Hulp van buitenaf
          </Text>
          {canChange && (
            <Switch
              accessibilityLabel="Hulp van buitenaf"
              value={on}
              disabled={busy}
              onValueChange={(value) => void change(value)}
              trackColor={{ true: colors.door, false: colors.dusk }}
              ios_backgroundColor={colors.dusk}
              thumbColor={colors.paper}
            />
          )}
        </View>
        <Text style={signText.body}>{on ? outsideHelp : outsideHelpOff}</Text>
        {!canChange && (
          <Text style={signText.body}>
            {on ? 'Staat aan.' : 'Staat uit.'} Wie het account beheert, kan dit veranderen.
          </Text>
        )}
        {problem && (
          <Text accessibilityRole="alert" style={styles.problem}>
            {problem}
          </Text>
        )}
      </View>
    </View>
  );
}

const strong = { fontFamily: 'NunitoSans_800ExtraBold', fontSize: 16, lineHeight: 21 } as const;
const body = { color: colors.night, fontFamily: 'NunitoSans_500Medium' } as const;
export const signText = StyleSheet.create({
  strong,
  body: { ...body, fontSize: 17, lineHeight: 24 },
  small: { ...body, fontSize: 15, lineHeight: 20 },
  onBrick: { ...body, color: colors.paper, fontSize: 17, lineHeight: 24 },
  heading: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 24,
    lineHeight: 29,
  },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flexible: { flex: 1 },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center' },
  sky: {
    paddingBottom: 18,
    borderBottomWidth: 12,
    borderBottomColor: pavement,
    backgroundColor: colors.noon,
  },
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
    fontSize: 32,
    lineHeight: 38,
  },
  problem: { ...strong, padding: 14, backgroundColor: colors.mailbox, color: colors.paper },
  plate: { padding: 5, borderRadius: 9 },
  loose: { transform: [{ rotate: '1.3deg' }], transformOrigin: 'top left' },
  edge: {
    gap: 6,
    paddingHorizontal: 26,
    paddingVertical: 20,
    borderWidth: 4,
    borderRadius: 5,
  },
  screw: { position: 'absolute' },
  words: { fontFamily: 'Caprasimo_400Regular', fontSize: 23, lineHeight: 29 },
  link: { padding: 3, borderRadius: 8 },
  linkEdge: { paddingHorizontal: 14, paddingVertical: 9, borderWidth: 3, borderRadius: 5 },
  linkTop: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, alignItems: 'baseline' },
  linkTitle: {
    flexGrow: 1,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 20,
    lineHeight: 26,
  },
  below: {
    paddingTop: 14,
    paddingHorizontal: 20,
    borderTopWidth: 12,
    borderTopColor: pavement,
    backgroundColor: roadColor,
  },
  waiting: { padding: 24 },
  road: {
    padding: 20,
    borderTopWidth: 12,
    borderTopColor: pavement,
    backgroundColor: roadColor,
  },
  help: { gap: 8 },
  helpTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
});
