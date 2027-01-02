import type { Metadata } from 'next';
import Link from 'next/link';
import { login } from '../../../lib/actions';
import { pendingInvitation } from '../../../lib/invitations';
import { wantsToWithdraw } from '../../../lib/wishes';
import { PostForm } from '../post-form';
import { Postcard } from '../postcard';

export const metadata: Metadata = { title: 'Inloggen | Family Gazette' };

export default async function LoginPage(props: {
  searchParams: Promise<{ wachtwoord?: string | string[] }>;
}) {
  const changed = (await props.searchParams).wachtwoord === 'nieuw';
  const invitation = await pendingInvitation();
  const withdrawing = !invitation && (await wantsToWithdraw());
  return (
    <Postcard
      title="Je hebt post"
      text={
        changed
          ? 'Je nieuwe wachtwoord is bewaard. Log ermee in.'
          : invitation
            ? `Log in en ${invitation.then}.`
            : withdrawing
              ? 'Log in om je aankoop te herroepen.'
              : 'Log in om je brievenbussen te openen.'
      }
    >
      <PostForm
        action={login}
        submit="Open mijn post"
        initial={invitation && { email: invitation.email }}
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
        <Link href="/wachtwoord">Wachtwoord vergeten?</Link>
        {withdrawing ? (
          <>
            <Link href="/herroepen/formulier">Lukt het niet? Herroep op papier</Link>
            <Link href="/contact">Of stuur ons een bericht</Link>
          </>
        ) : (
          <Link href="/account-maken">Ik heb nog geen account</Link>
        )}
      </PostForm>
    </Postcard>
  );
}
