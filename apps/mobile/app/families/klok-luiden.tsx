import { belfrySceneAspectRatio, colors } from '@fgos/design';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Action } from '../../components/action';
import { BelfryScene, belfryText } from '../../components/belfry';
import { askForBells, rememberAnswer } from '../../lib/bells';
import { useSession } from '../../lib/session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/families'));

/** Explains what rings before the phone asks its own question, because it asks only once. */
export default function BellQuestionScreen() {
  const { client } = useSession();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // On a small phone the answers have to be on the screen too.
  const share = height < 700 ? 0.46 : 0.6;
  const [busy, setBusy] = useState(false);
  const answer = async (wanted: boolean) => {
    if (busy) return;
    setBusy(true);
    const state = wanted ? await askForBells(client).catch(() => undefined) : undefined;
    if (!wanted) await rememberAnswer().catch(() => undefined);
    // Which bells ring is the next thing to choose.
    if (state === 'on') router.replace('/families/klokken');
    else back();
  };
  return (
    <ScrollView
      style={styles.screen}
      bounces={false}
      contentContainerStyle={[styles.content, { paddingTop: insets.top }]}
    >
      <View style={styles.scene}>
        <BelfryScene width={Math.min(width, share * height * belfrySceneAspectRatio)} />
      </View>
      <View style={[styles.question, { paddingBottom: insets.bottom + 18 }]}>
        <View style={styles.column}>
          <Text accessibilityRole="header" style={belfryText.title}>
            Zullen we de klok luiden?
          </Text>
          <Text style={belfryText.body}>
            We sturen je enkel een seintje als er iets is om te lezen, te schrijven of te vieren.
            Jij kiest wat.
          </Text>
          <Action
            label="Ja, geef me een seintje"
            tone="primary"
            busy={busy}
            onPress={() => void answer(true)}
          />
          <Action label="Nu even niet" tone="link" onPress={() => void answer(false)} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.apricot },
  content: { flexGrow: 1 },
  scene: { flexGrow: 1, alignItems: 'center', justifyContent: 'flex-end' },
  question: { paddingTop: 24, paddingHorizontal: 24, backgroundColor: colors.paper },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 12 },
});
