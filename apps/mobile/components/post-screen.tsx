import { airmailAspectRatio, airmailSvg, colors } from '@fgos/design';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';

const EDGE = 44;

/** The table on which the post lies, with airmail edging along the bottom. */
export function PostScreen({
  background = 'apricot',
  children,
}: {
  background?: 'apricot' | 'dawn';
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors[background] }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.logo}>Family Gazette</Text>
        {children}
      </ScrollView>
      <View style={[styles.edge, { height: EDGE + insets.bottom }]} accessible={false}>
        <SvgXml xml={airmailSvg} width={EDGE * airmailAspectRatio} height={EDGE} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  logo: {
    paddingHorizontal: 4,
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 23,
  },
  edge: { overflow: 'hidden', backgroundColor: colors.paper },
});
