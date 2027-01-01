import {
  describeMessageDay,
  describePhotos,
  type Media,
  type Message,
  messageTypeLabels,
} from '@fgos/contracts';
import { colors, pegAspectRatio, pegSvg, ropeSvg } from '@fgos/design';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  type ImageStyle,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Action } from './action';
import { pavement } from './street-screen';

/** A washing line from edge to edge, behind what hangs on it. */
export function Rope({ height = 36 }: { height?: number }) {
  const { width } = useWindowDimensions();
  return (
    <View style={styles.rope} accessible={false} importantForAccessibility="no-hide-descendants">
      <SvgXml xml={ropeSvg} width={width} height={height} />
    </View>
  );
}

export function Peg({ style }: { style: ViewStyle }) {
  return (
    <View
      style={[styles.peg, style]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml xml={pegSvg} width={36 * pegAspectRatio} height={36} />
    </View>
  );
}

/** The address of a photo changes every few minutes; the photo itself never does. */
export function Photo(props: {
  media: Media;
  size: 'thumbnail' | 'display';
  style: ImageStyle;
  label?: string;
}) {
  const { media, size, style, label } = props;
  const uri = size === 'thumbnail' ? media.thumbnailUrl : media.displayUrl;
  return (
    <Image
      source={uri ? { uri, cacheKey: `${media.id}-${size}` } : undefined}
      contentFit="cover"
      accessible={label !== undefined}
      accessibilityLabel={label ?? ''}
      style={[styles.photo, style]}
    />
  );
}

export function Signature({ message, small }: { message: Message; small?: boolean }) {
  return (
    <View style={styles.signature}>
      <View style={styles.flexible}>
        <Text style={lineText.strong}>{message.authorName}</Text>
        <Text style={styles.day}>{describeMessageDay(message)}</Text>
      </View>
      {!small && <Text style={lineText.strong}>{messageTypeLabels[message.messageType]}</Text>}
    </View>
  );
}

const tilts = ['-0.8deg', '1.3deg', '-1.4deg'];

/** A message on the line. `place` decides how it hangs. */
export function Card(props: { message: Message; place: number; small: boolean }) {
  const { message, place, small } = props;
  const { body, media } = message;
  const shown = media.slice(0, small ? 1 : 3);
  const more = media.length - shown.length;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({
          pathname: '/families/[familyId]/bericht',
          params: { familyId: message.familyId, messageId: message.id },
        })
      }
      style={[
        styles.card,
        small && styles.small,
        shown.length === 0 && styles.textOnly,
        place % 3 === 2 && styles.cream,
        { transform: [{ rotate: tilts[place % 3] ?? '0deg' }] },
      ]}
    >
      <Peg style={{ left: '14%' }} />
      <Peg style={{ right: '14%' }} />
      {shown.length > 0 && (
        <View style={[styles.photos, { height: small ? 104 : 190 }]}>
          {shown.map((photo) => (
            <Photo key={photo.id} media={photo} size="thumbnail" style={styles.flexible} />
          ))}
        </View>
      )}
      <Text
        style={body ? [styles.words, small && styles.wordsSmall] : lineText.body}
        numberOfLines={small ? 6 : 7}
      >
        {body || describePhotos(message)}
      </Text>
      {more > 0 && (
        <Text style={lineText.strong}>En nog {more === 1 ? '1 foto' : `${more} foto’s`}</Text>
      )}
      <Signature message={message} small={small} />
    </Pressable>
  );
}

export function LineTop({ title, text }: { title: string; text?: string | undefined }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.column, { paddingTop: insets.top + 12, paddingBottom: 24 }]}>
      <View style={[styles.sun, { top: insets.top + 14 }]} />
      <View style={styles.top}>
        <Text style={styles.logo}>Family Gazette</Text>
        {router.canGoBack() && <Action label="Terug" tone="link" onPress={() => router.back()} />}
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {text && <Text style={lineText.body}>{text}</Text>}
    </View>
  );
}

/** The grass below, with the one thing to do here. */
export function Grass({ children }: { children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.grass, { paddingBottom: insets.bottom + 14 }]}>
      <View style={styles.grassInner}>{children}</View>
    </View>
  );
}

/** A screen under the line that scrolls as a whole. */
export function LineScreen(props: {
  title: string;
  text?: string | undefined;
  ground?: 'noon' | 'paper';
  children?: ReactNode;
}) {
  const { title, text, ground = 'noon', children } = props;
  return (
    <KeyboardAvoidingView
      style={[styles.screen, ground === 'paper' && { backgroundColor: pavement }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={styles.sky}>
          <LineTop title={title} text={text} />
        </View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** While there is nothing to show yet, or nothing may be shown. */
export function LineWaiting({ problem, retry }: { problem?: string | undefined; retry(): void }) {
  return (
    <LineScreen title={problem ? 'De lijn is even leeg' : 'Even kijken'}>
      <View style={[styles.column, styles.waiting]}>
        {problem ? (
          <>
            <Text accessibilityRole="alert" style={lineText.body}>
              {problem}
            </Text>
            <Action label="Opnieuw proberen" tone="primary" onPress={retry} />
          </>
        ) : (
          <ActivityIndicator color={colors.night} size="large" />
        )}
      </View>
    </LineScreen>
  );
}

const display = { color: colors.night, fontFamily: 'Caprasimo_400Regular' } as const;
const strong = {
  color: colors.night,
  fontFamily: 'NunitoSans_800ExtraBold',
  fontSize: 16,
} as const;

export const lineText = StyleSheet.create({
  body: {
    color: colors.night,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 18,
    lineHeight: 26,
  },
  strong,
  story: { ...display, fontSize: 24, lineHeight: 32 },
  heading: { ...display, fontSize: 25, lineHeight: 30 },
  problem: { ...strong, padding: 14, backgroundColor: colors.mailbox, color: colors.paper },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.noon },
  sky: { backgroundColor: colors.noon },
  flexible: { flex: 1 },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 20 },
  sun: {
    position: 'absolute',
    right: 20,
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: colors.lamp,
  },
  top: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logo: { ...display, fontSize: 23 },
  title: { ...display, marginTop: 8, fontSize: 38, lineHeight: 43 },
  rope: { position: 'absolute', top: 0, left: 0, right: 0 },
  peg: { position: 'absolute', top: -17, zIndex: 1 },
  photo: { backgroundColor: colors.noon },
  card: {
    flex: 1,
    gap: 10,
    padding: 12,
    backgroundColor: colors.paper,
    transformOrigin: 'top',
  },
  small: { gap: 8, padding: 9 },
  textOnly: { paddingTop: 28 },
  cream: { backgroundColor: pavement },
  photos: { flexDirection: 'row', gap: 8 },
  words: { ...display, fontSize: 23, lineHeight: 29 },
  wordsSmall: { fontSize: 17, lineHeight: 22 },
  signature: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  day: { color: colors.night, fontFamily: 'NunitoSans_500Medium', fontSize: 15 },
  grass: {
    paddingTop: 14,
    paddingHorizontal: 20,
    borderTopWidth: 10,
    borderTopColor: pavement,
    backgroundColor: colors.door,
  },
  grassInner: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  waiting: { gap: 16 },
});
