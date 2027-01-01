import type { Metadata } from 'next';
import Link from 'next/link';
import { login } from '../../../lib/actions';
import { PostForm } from '../post-form';
import { Postcard } from '../postcard';

export const metadata: Metadata = { title: 'Inloggen | Family Gazette' };

export default function LoginPage() {
  return (
    <Postcard title="Je hebt post" text="Log in om je brievenbussen te openen.">
      <PostForm
        action={login}
        submit="Open mijn post"
        fields={[
          { name: 'email', label: 'E-mailadres', type: 'email', autoComplete: 'email' },
          {
            name: 'password',
            label: 'Wachtwoord',
            type: 'password',
            autoComplete: 'current-password',
          },
        ]}
      >
        <Link href="/account-maken">Ik heb nog geen account</Link>
      </PostForm>
    </Postcard>
  );
}
