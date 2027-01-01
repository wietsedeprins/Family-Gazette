import { colors } from '@fgos/design';
import { Pressable, StyleSheet, Text } from 'react-native';

export type Tone =
  'primary' | 'night' | 'secondary' | 'dashed' | 'lamp' | 'link' | 'linkOnDark' | 'linkOnBrick';

export function Action(props: { label: string; tone: Tone; onPress: () => void; busy?: boolean }) {
  const { label, tone, onPress, busy = false } = props;
  const isLink = tone === 'link' || tone === 'linkOnDark' || tone === 'linkOnBrick';
  const isLight =
    tone === 'primary' || tone === 'night' || tone === 'linkOnDark' || tone === 'linkOnBrick';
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
      <Text style={[styles.label, !isLight && styles.labelDark, isLink && styles.labelLink]}>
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
  night: { backgroundColor: colors.night },
  lamp: { backgroundColor: colors.lamp },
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
