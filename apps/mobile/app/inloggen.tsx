import { checkForm, describeProblem, loginRequestSchema } from '@fgos/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { Action } from '../components/action';
import { PostScreen } from '../components/post-screen';
import { Postcard } from '../components/postcard';
import { useSession } from '../lib/session';

export default function LoginScreen() {
  const { client, setSignedIn } = useSession();
  // Filled in when someone comes from an invitation, which only works for that address.
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  return (
    <PostScreen>
      <Postcard
        title="Je hebt post"
        submit="Open mijn post"
        check={(values) => checkForm(loginRequestSchema, values)}
        send={async (data) => {
          const result = await client.signIn('/auth/login', data);
          if (!result.ok) return describeProblem(result.status);
          setSignedIn(true);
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
          {
            name: 'password',
            label: 'Wachtwoord',
            secret: true,
            autoComplete: 'current-password',
            textContentType: 'password',
          },
        ]}
        other={{
          label: 'Ik heb nog geen account',
          onPress: () => router.replace({ pathname: '/account-maken', params: { email } }),
        }}
      />
      <Action
        label="Wachtwoord vergeten?"
        tone="link"
        onPress={() => router.push({ pathname: '/wachtwoord', params: { email } })}
      />
    </PostScreen>
  );
}
