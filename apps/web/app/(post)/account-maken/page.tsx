import { passwordMinLength } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { register } from '../../../lib/actions';
import { pendingInvitation } from '../../../lib/invitations';
import { PostForm } from '../post-form';
import { Postcard } from '../postcard';

export const metadata: Metadata = { title: 'Account maken | Family Gazette' };

export default async function RegisterPage() {
  const invitation = await pendingInvitation();
  return (
    <Postcard
      title="Stuur je eerste kaart"
      text={
        invitation
          ? `Drie regels en je hoort bij ${invitation.familyName}. Hou het e-mailadres van je uitnodiging, want die geldt alleen voor dat adres.`
          : 'Drie regels en je account is klaar. Hoe je hier tekent, zo staat je naam straks onder je berichten in de krant.'
      }
    >
      <PostForm
        action={register}
        submit="Post mijn kaart"
        initial={invitation && { email: invitation.email }}
        fields={[
          { name: 'displayName', label: 'Van', autoComplete: 'name' },
          { name: 'email', label: 'E-mailadres', type: 'email', autoComplete: 'email' },
          {
            name: 'password',
            label: `Wachtwoord, minstens ${passwordMinLength} tekens`,
            type: 'password',
            autoComplete: 'new-password',
          },
        ]}
      >
        <Link href="/inloggen">Ik heb al een account</Link>
      </PostForm>
    </Postcard>
  );
}
