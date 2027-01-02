import { passwordMinLength } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { setNewPassword } from '../../../../lib/actions';
import { MailedToken } from '../../mailed-token';
import { PostForm } from '../../post-form';
import { Postcard } from '../../postcard';

export const metadata: Metadata = { title: 'Nieuw wachtwoord | Family Gazette' };

export default function NewPasswordPage() {
  return (
    <Postcard
      title="Een nieuwe sleutel"
      text="Kies een nieuw wachtwoord. Overal waar je nog ingelogd was, log je daarna opnieuw in."
    >
      <PostForm
        action={setNewPassword}
        submit="Bewaar mijn wachtwoord"
        fields={[
          {
            name: 'password',
            label: `Nieuw wachtwoord, minstens ${passwordMinLength} tekens`,
            type: 'password',
            autoComplete: 'new-password',
          },
        ]}
      >
        <MailedToken />
        <Link href="/wachtwoord">Vraag een nieuwe link</Link>
      </PostForm>
    </Postcard>
  );
}
