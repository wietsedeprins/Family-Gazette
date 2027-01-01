import { checkForm, describeProblem, loginRequestSchema } from '@fgos/contracts';
import { router } from 'expo-router';
import { PostScreen } from '../components/post-screen';
import { Postcard } from '../components/postcard';
import { useSession } from '../lib/session';

export default function LoginScreen() {
  const { client, setSignedIn } = useSession();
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
          onPress: () => router.replace('/account-maken'),
        }}
      />
    </PostScreen>
  );
}
