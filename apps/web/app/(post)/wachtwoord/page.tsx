import type { Metadata } from 'next';
import Link from 'next/link';
import { askPasswordLink } from '../../../lib/actions';
import { PostForm } from '../post-form';
import styles from '../post.module.css';
import { Postcard } from '../postcard';

export const metadata: Metadata = { title: 'Wachtwoord vergeten | Family Gazette' };

export default async function ForgottenPasswordPage(props: {
  searchParams: Promise<{ post?: string | string[] }>;
}) {
  const sent = (await props.searchParams).post === 'verstuurd';
  return (
    <Postcard
      title={sent ? 'Kijk in je bus' : 'Sleutel kwijt?'}
      text={
        sent
          ? 'Hoort er een account bij dat adres, dan valt er zo een mail in je bus. De link erin werkt een uur.'
          : 'Schrijf je e-mailadres op de kaart. We sturen je een link om een nieuw wachtwoord te kiezen.'
      }
    >
      {sent ? (
        <div className={styles.done} role="status">
          <p>Geen mail gekregen? Kijk bij de ongewenste post, of probeer een ander adres.</p>
          <p className={styles.actions}>
            <Link href="/wachtwoord">Probeer opnieuw</Link>
            <Link href="/inloggen">Naar inloggen</Link>
          </p>
        </div>
      ) : (
        <PostForm
          action={askPasswordLink}
          submit="Stuur me een link"
          fields={[{ name: 'email', label: 'E-mailadres', type: 'email', autoComplete: 'email' }]}
        >
          <Link href="/inloggen">Ik weet het weer</Link>
        </PostForm>
      )}
    </Postcard>
  );
}
