import type { FormCheck } from '@fgos/contracts';
import { router } from 'expo-router';
import { PostForm } from '../../components/post-form';
import { StreetScreen } from '../../components/street-screen';
import { type InvitationKind, readInvitation } from '../../lib/invitation-link';

const screens = {
  familie: '/uitnodiging/[token]',
  bewoner: '/uitnodiging/bewoner/[token]',
  team: '/uitnodiging/team/[token]',
} as const;

function check({
  link = '',
}: Record<string, string>): FormCheck<{ kind: InvitationKind; token: string }> {
  const invitation = readInvitation(link);
  return invitation
    ? { ok: true, data: invitation }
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
        send={async ({ kind, token }) => {
          router.replace({ pathname: screens[kind], params: { token } });
          return undefined;
        }}
        fields={[{ name: 'link', label: 'Link uit de e-mail', keyboardType: 'url' }]}
      />
    </StreetScreen>
  );
}
