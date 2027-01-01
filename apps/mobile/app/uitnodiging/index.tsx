import type { FormCheck } from '@fgos/contracts';
import { router } from 'expo-router';
import { PostForm } from '../../components/post-form';
import { StreetScreen } from '../../components/street-screen';
import { invitationToken } from '../../lib/invitation-link';

function check({ link = '' }: Record<string, string>): FormCheck<string> {
  const token = invitationToken(link);
  return token
    ? { ok: true, data: token }
    : { ok: false, errors: { link: 'Plak de hele link uit de e-mail.' } };
}

export default function PasteInvitationScreen() {
  return (
    <StreetScreen
      title="Je bent uitgenodigd"
      text="Kopieer de link uit de e-mail en plak hem hier."
      houses={[0, 1, 2]}
    >
      <PostForm
        submit="Open mijn uitnodiging"
        check={check}
        send={async (token) => {
          router.replace({ pathname: '/uitnodiging/[token]', params: { token } });
          return undefined;
        }}
        fields={[{ name: 'link', label: 'Link uit de e-mail', keyboardType: 'url' }]}
      />
    </StreetScreen>
  );
}
