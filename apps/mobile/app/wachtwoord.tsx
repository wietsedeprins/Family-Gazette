import { checkForm, describeProblem, passwordResetRequestSchema } from '@fgos/contracts';
import { colors } from '@fgos/design';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Action } from '../components/action';
import { PostScreen } from '../components/post-screen';
import { Postcard } from '../components/postcard';
import { useSession } from '../lib/session';

/** Asks for the link. The mail opens the website, where the new password is chosen. */
export default function ForgottenPasswordScreen() {
  const { client } = useSession();
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const [sent, setSent] = useState(false);
  return (
    <PostScreen>
      {sent ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            Kijk in je bus
          </Text>
          <Text style={styles.text}>
            Hoort er een account bij dat adres, dan valt er zo een mail in je bus. De link erin
            werkt een uur. Kies daar je nieuwe wachtwoord en log dan hier in.
          </Text>
          <Action label="Naar inloggen" tone="primary" onPress={() => router.back()} />
        </View>
      ) : (
        <Postcard
          title="Sleutel kwijt?"
          submit="Stuur me een link"
          check={(values) => checkForm(passwordResetRequestSchema, values)}
          send={async (data) => {
            const result = await client.request('/auth/password-reset', {
              method: 'POST',
              body: data,
              schema: z.unknown(),
            });
            if (!result.ok) return describeProblem(result.status);
            setSent(true);
            return undefined;
          }}
          initial={{ email }}
          fields={[
            {
              name: 'email',
              label: 'E-mailadres',
              keyboardType: 'email-address',
              autoComplete: 'email',
              textContentType: 'username',
            },
          ]}
          other={{ label: 'Ik weet het weer', onPress: () => router.back() }}
        />
      )}
    </PostScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16, padding: 22, backgroundColor: colors.paper },
  title: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 38,
    lineHeight: 42,
  },
  text: {
    color: colors.night,
    fontFamily: 'NunitoSans_500Medium',
    fontSize: 18,
    lineHeight: 26,
  },
});
