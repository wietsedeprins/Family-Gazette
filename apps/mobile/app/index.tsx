import { colors, streetAspectRatio, streetSvg } from '@fgos/design';
import { Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Action } from '../components/action';
import { Sunrise } from '../components/sunrise';

// Invitations by e-mail arrive in Sprint 2; until then the button says so instead of doing nothing.
const notYet = () =>
  Alert.alert('Nog even geduld', 'Een uitnodiging openen kan binnenkort in deze app.');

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
        <Action
          label="Begin jullie krant"
          tone="primary"
          onPress={() => router.push('/account-maken')}
        />
        <Action label="Ik heb een uitnodiging" tone="secondary" onPress={notYet} />
        <Action
          label="Ik heb al een account"
          tone="linkOnDark"
          onPress={() => router.push('/inloggen')}
        />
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
});
