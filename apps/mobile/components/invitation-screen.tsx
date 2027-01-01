import type { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { colors } from '@fgos/design';
import { Action } from './action';
import { HouseScreen, houseText, Pane } from './house-screen';
import { pavement } from './street-screen';

export const unusable =
  'Deze uitnodiging is al beantwoord, ingetrokken of ouder dan 7 dagen. Vraag een nieuwe aan wie je uitnodigde.';
export const otherAddress = (email: string) =>
  `Deze uitnodiging is voor ${email}. Log uit en ga verder met dat adres.`;

/** An invitation that is about the building: a window on a brick wall, and the question below. */
export function InvitationScreen(props: {
  title: string;
  families?: number;
  problem?: string | undefined;
  /** Only when loading the invitation itself failed. */
  retry?: (() => void) | undefined;
  signOut?: (() => void) | undefined;
  children?: ReactNode;
}) {
  const { title, families = 0, problem, retry, signOut, children } = props;
  const { width } = useWindowDimensions();
  return (
    <HouseScreen
      title={title}
      front="noon"
      drawing={
        <View style={styles.wall}>
          <Pane families={families} width={Math.min(width - 96, 300)} />
        </View>
      }
    >
      {problem && (
        <Text accessibilityRole="alert" style={[houseText.dark, houseText.strong]}>
          {problem}
        </Text>
      )}
      {children}
      {retry && <Action label="Opnieuw proberen" tone="secondary" onPress={retry} />}
      {signOut && <Action label="Uitloggen" tone="link" onPress={signOut} />}
    </HouseScreen>
  );
}

const styles = StyleSheet.create({
  wall: {
    alignItems: 'center',
    marginTop: 20,
    paddingTop: 24,
    borderTopWidth: 14,
    borderTopColor: pavement,
    backgroundColor: colors.brick,
  },
});
