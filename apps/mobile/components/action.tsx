import { colors } from '@fgos/design';
import { Pressable, StyleSheet, Text } from 'react-native';

export type Tone = 'primary' | 'secondary' | 'dashed' | 'link' | 'linkOnDark';

export function Action(props: { label: string; tone: Tone; onPress: () => void; busy?: boolean }) {
  const { label, tone, onPress, busy = false } = props;
  const isLink = tone === 'link' || tone === 'linkOnDark';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        isLink ? styles.link : styles[tone],
        (pressed || busy) && styles.pressed,
      ]}
    >
      <Text
        style={[
          styles.label,
          tone !== 'primary' && tone !== 'linkOnDark' && styles.labelDark,
          isLink && styles.labelLink,
        ]}
      >
        {busy ? 'Onderweg…' : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  action: {
    minHeight: 56,
    justifyContent: 'center',
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  primary: { backgroundColor: colors.mailbox },
  secondary: { backgroundColor: colors.paper },
  dashed: {
    borderWidth: 3,
    borderStyle: 'dashed',
    borderColor: colors.night,
    backgroundColor: colors.paper,
  },
  link: { minHeight: 48 },
  pressed: { opacity: 0.8 },
  label: {
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
    fontSize: 18,
    textAlign: 'center',
  },
  labelDark: { color: colors.night },
  labelLink: { fontSize: 16, textDecorationLine: 'underline' },
});
