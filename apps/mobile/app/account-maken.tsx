import {
  checkForm,
  describeProblem,
  passwordMinLength,
  registerRequestSchema,
} from '@fgos/contracts';
import { router } from 'expo-router';
import { PostScreen } from '../components/post-screen';
import { Postcard } from '../components/postcard';
import { useSession } from '../lib/session';

export default function RegisterScreen() {
  const { client, setSignedIn } = useSession();
  return (
    <PostScreen>
      <Postcard
        title="Stuur je eerste kaart"
        submit="Post mijn kaart"
        check={(values) => checkForm(registerRequestSchema, values)}
        send={async (data) => {
          const result = await client.signIn('/auth/register', data);
          if (!result.ok) return describeProblem(result.status);
          setSignedIn(true);
          return undefined;
        }}
        fields={[
          { name: 'displayName', label: 'Van', autoComplete: 'name', textContentType: 'name' },
          {
            name: 'email',
            label: 'E-mailadres',
            keyboardType: 'email-address',
            autoComplete: 'email',
            textContentType: 'username',
          },
          {
            name: 'password',
            label: `Wachtwoord, minstens ${passwordMinLength} tekens`,
            secret: true,
            autoComplete: 'new-password',
            textContentType: 'newPassword',
          },
        ]}
        other={{ label: 'Ik heb al een account', onPress: () => router.replace('/inloggen') }}
      />
    </PostScreen>
  );
}
