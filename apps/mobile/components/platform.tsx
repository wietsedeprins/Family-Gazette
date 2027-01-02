import {
  addressLine,
  type PrintOptions,
  type PrintOrder,
  type PrintStop,
  printStops,
} from '@fgos/contracts';
import { colors, platformColors, signDiscSvgs, trainAspectRatio, trainSvg } from '@fgos/design';
import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { kioskText } from './kiosk';

const TRAIN = 322;
const SIGN = 50;

export function Back({ color }: { color: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Terug"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/families'))}
    >
      <Svg viewBox="0 0 44 44" width={44} height={44}>
        <Path d="M26 12L15 22l11 10" fill="none" stroke={color} strokeWidth={5} />
      </Svg>
    </Pressable>
  );
}

/** The train on its track below the title, and the ground that everything else stands on. */
export function PlatformScreen(props: {
  title: string;
  text?: string | undefined;
  problem?: string | undefined;
  children?: ReactNode;
}) {
  const { title, text, problem, children } = props;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <View style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        bounces={false}
        contentContainerStyle={styles.content}
      >
        <View style={[styles.sky, { paddingTop: insets.top + 8 }]}>
          <View style={styles.top}>
            <Back color={colors.night} />
            <View style={styles.flexible}>
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              {text && <Text style={kioskText.body}>{text}</Text>}
            </View>
          </View>
          <View
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={{ marginLeft: Math.min(0, width - TRAIN - 76) }}
          >
            <SvgXml xml={trainSvg(2)} width={TRAIN} height={TRAIN / trainAspectRatio(2)} />
          </View>
        </View>
        <View style={styles.rail} />
        {problem && (
          <Text accessibilityRole="alert" style={styles.problem}>
            {problem}
          </Text>
        )}
        {children}
      </ScrollView>
    </View>
  );
}

const spoken: Record<PrintStop['state'], string> = {
  passed: 'gebeurd',
  here: 'hier is ze nu',
  ahead: 'nog niet',
};

/** The four signs along the track, from the order to the letterbox. */
export function Stops({ order }: { order: PrintOrder }) {
  const stops = printStops(order);
  return (
    <View style={styles.stops}>
      {stops.map(({ label, when, state }, at) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label}: ${when}, ${spoken[state]}`}
          style={styles.stop}
        >
          <View style={styles.side}>
            {at < stops.length - 1 && (
              <View style={styles.track}>
                {Array.from({ length: 12 }, (_, sleeper) => (
                  <View key={sleeper} style={styles.sleeper} />
                ))}
              </View>
            )}
            <SvgXml xml={signDiscSvgs[state]} width={SIGN} height={SIGN} />
          </View>
          <View style={styles.flexible}>
            <Text style={kioskText.heading}>{label}</Text>
            <Text style={state === 'here' ? kioskText.strong : kioskText.body}>{when}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** A yes or no that is saved by whoever shows it. */
export function Check(props: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { label, checked, onChange } = props;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={styles.check}
    >
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked && (
          <Svg viewBox="0 0 30 30" width={22} height={22}>
            <Path d="M6 15l6 7 12-14" fill="none" stroke={colors.paper} strokeWidth={4.5} />
          </Svg>
        )}
      </View>
      <Text style={[kioskText.body, styles.flexible]}>{label}</Text>
    </Pressable>
  );
}

/** In one order. The plan of the family can have fewer left. */
const MOST = 20;

/** For whom, and how many: what stands on the yellow stub of the ticket. */
export function TicketFields(props: {
  recipients: PrintOptions['recipients'];
  recipientId: string;
  copies: number;
  /** How many copies the plan still has this month. */
  left: number;
  onRecipient: (id: string) => void;
  onCopies: (copies: number) => void;
}) {
  const { recipients, recipientId, copies, left, onRecipient, onCopies } = props;
  const most = Math.min(MOST, left);
  const step = (by: 1 | -1) => onCopies(Math.min(most, Math.max(1, copies + by)));
  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel="Voor wie is de afdruk?">
        <Text style={kioskText.strong}>Voor wie is de afdruk?</Text>
        {recipients.map(({ id, displayName, address, openOrderId }) => {
          const ready = address !== null && openOrderId === null;
          const checked = ready && id === recipientId;
          const about = openOrderId
            ? 'Al besteld'
            : address
              ? addressLine(address)
              : 'Vul eerst het adres aan, in de straat';
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked, disabled: !ready }}
              accessibilityLabel={`${displayName}, ${about}`}
              disabled={!ready}
              onPress={() => onRecipient(id)}
              style={styles.who}
            >
              <View style={[styles.radio, !ready && styles.faded]}>
                {checked && <View style={styles.dot} />}
              </View>
              <View style={styles.flexible}>
                <Text style={kioskText.strong}>{displayName}</Text>
                <Text style={kioskText.body}>{about}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.amount}>
        <Text style={[kioskText.strong, styles.flexible]}>Hoeveel exemplaren?</Text>
        <Step label="Eén minder" sign="−" onPress={() => step(-1)} />
        <TextInput
          accessibilityLabel="Hoeveel exemplaren?"
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          value={copies ? String(copies) : ''}
          onChangeText={(text) => onCopies(Math.min(most, Number(text.replace(/\D/g, ''))))}
          onBlur={() => onCopies(Math.max(1, copies))}
          style={[kioskText.heading, styles.count]}
        />
        <Step label="Eén meer" sign="+" onPress={() => step(1)} />
      </View>
      <Text style={kioskText.body}>
        {left === 1
          ? 'In jullie abonnement zit deze maand nog één exemplaar.'
          : `In jullie abonnement zitten deze maand nog ${left} exemplaren.`}
      </Text>
    </>
  );
}

const Step = (props: { label: string; sign: string; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={props.label}
    onPress={props.onPress}
    style={({ pressed }) => [styles.step, pressed && styles.faded]}
  >
    <Text style={styles.sign}>{props.sign}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: platformColors.ground },
  flexible: { flex: 1 },
  faded: { opacity: 0.5 },
  content: { flexGrow: 1 },
  sky: { gap: 18, backgroundColor: colors.apricot },
  top: { flexDirection: 'row', gap: 6, paddingLeft: 8, paddingRight: 20 },
  title: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 30,
    lineHeight: 36,
  },
  rail: { height: 6, backgroundColor: colors.night },
  problem: {
    padding: 14,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 16,
    lineHeight: 21,
  },
  stops: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 26,
  },
  stop: { flexDirection: 'row', gap: 20, minHeight: 88, paddingBottom: 16 },
  side: { width: SIGN },
  track: {
    position: 'absolute',
    top: SIGN - 4,
    bottom: -18,
    left: 14,
    width: 22,
    overflow: 'hidden',
    borderColor: colors.night,
    borderLeftWidth: 5,
    borderRightWidth: 5,
  },
  sleeper: { height: 8, marginBottom: 12, backgroundColor: platformColors.sleeper },
  check: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.night,
    borderRadius: 5,
    backgroundColor: colors.paper,
  },
  boxOn: { borderColor: colors.mailbox, backgroundColor: colors.mailbox },
  who: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: colors.night,
  },
  radio: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.night,
    borderRadius: 13,
    backgroundColor: colors.paper,
  },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.mailbox },
  amount: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  count: { width: 48, minHeight: 48, padding: 0, textAlign: 'center' },
  step: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.night,
  },
  sign: {
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 24,
    lineHeight: 30,
  },
});
