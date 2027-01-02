import type { Metadata } from 'next';
import Link from 'next/link';
import { confirmEmail } from '../../../lib/actions';
import { MailedToken } from '../mailed-token';
import { PostForm } from '../post-form';
import styles from '../post.module.css';
import { Postcard } from '../postcard';

export const metadata: Metadata = { title: 'E-mailadres bevestigen | Family Gazette' };

/** Asks for a press on a button, because programs that check mail open every link in it. */
export default async function ConfirmEmailPage(props: {
  searchParams: Promise<{ adres?: string | string[] }>;
}) {
  const confirmed = (await props.searchParams).adres === 'bevestigd';
  return (
    <Postcard
      title={confirmed ? 'Goed aangekomen' : 'Is dit jouw adres?'}
      text={
        confirmed
          ? 'Je e-mailadres is bevestigd. Voortaan weten we dat de post bij jou terechtkomt.'
          : 'Eén druk op de knop en we weten dat onze post bij de juiste persoon in de bus valt.'
      }
    >
      {confirmed ? (
        <div className={styles.done} role="status">
          <Link href="/families" className={styles.button}>
            Naar mijn brievenbussen
          </Link>
        </div>
      ) : (
        <PostForm action={confirmEmail} submit="Ja, dit is mijn adres" fields={[]}>
          <MailedToken />
        </PostForm>
      )}
    </Postcard>
  );
}
