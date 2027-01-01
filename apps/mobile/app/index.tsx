import { colors, streetAspectRatio, streetSvg } from '@fgos/design';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Sunrise } from '../components/sunrise';

// Accounts arrive in Sprint 1; until then the buttons say so instead of doing nothing.
const notYet = () =>
  Alert.alert('Nog even geduld', 'Een account maken kan binnenkort in deze app.');

function Action({ label, tone }: { label: string; tone: 'primary' | 'secondary' | 'link' }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={notYet}
      style={({ pressed }) => [styles.action, styles[tone], pressed && styles.pressed]}
    >
      <Text
        style={[
          styles.label,
          tone === 'secondary' && styles.labelOnPaper,
          tone === 'link' && styles.labelLink,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function StartScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // The street is cropped around the mailbox, and shrinks on short screens to keep the buttons in view.
  const streetWidth = Math.max(width, Math.min(720, (height - 420) * 1.7));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} bounces={false}>
      <View style={styles.scene}>
        <Sunrise />
        <View style={[styles.intro, { paddingTop: insets.top + 16 }]}>
          <Text style={styles.logo}>Family Gazette</Text>
          <Text accessibilityRole="header" style={styles.title}>
            Goed nieuws valt in de bus
          </Text>
          <Text style={styles.text}>Jullie foto’s en verhalen, als krant bezorgd.</Text>
        </View>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel="Een Vlaamse straat bij zonsopgang, met een rode brievenbus waar de krant uit steekt"
          style={[styles.street, { marginLeft: (width - streetWidth) / 2, width: streetWidth }]}
        >
          <SvgXml xml={streetSvg} width={streetWidth} height={streetWidth / streetAspectRatio} />
        </View>
      </View>
      <View style={[styles.actions, { paddingBottom: insets.bottom + 16 }]}>
        <Action label="Begin jullie krant" tone="primary" />
        <Action label="Ik heb een uitnodiging" tone="secondary" />
        <Action label="Ik heb al een account" tone="link" />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.cobble },
  content: { flexGrow: 1 },
  scene: { flexGrow: 1, justifyContent: 'space-between', overflow: 'hidden' },
  intro: { alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingBottom: 24 },
  logo: { color: colors.paper, fontFamily: 'Caprasimo_400Regular', fontSize: 23 },
  title: {
    maxWidth: 420,
    color: colors.paper,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 46,
    lineHeight: 50,
    textAlign: 'center',
  },
  text: {
    maxWidth: 260,
    color: colors.paper,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 18,
    lineHeight: 26,
    textAlign: 'center',
  },
  street: { flexShrink: 0 },
  actions: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 11,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  action: { minHeight: 56, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 20 },
  primary: { backgroundColor: colors.mailbox },
  secondary: { backgroundColor: colors.paper },
  link: { minHeight: 48 },
  pressed: { opacity: 0.8 },
  label: {
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 18,
    textAlign: 'center',
  },
  labelOnPaper: { color: colors.night },
  labelLink: { fontSize: 16, textDecorationLine: 'underline' },
});
