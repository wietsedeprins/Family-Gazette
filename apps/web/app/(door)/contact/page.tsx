import { type Company, companySchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { callApi } from '../../../lib/api';
import { DoorPage, Facts, Missing } from '../door';
import styles from '../door.module.css';
import { ContactForm } from './contact-form';

export const metadata: Metadata = { title: 'Contact | Family Gazette' };

export default async function ContactPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ verstuurd }, company] = await Promise.all([
    props.searchParams,
    callApi('/company', { schema: companySchema }),
  ]);
  return (
    <DoorPage here="/contact" ground="wall">
      <div className={`${styles.wide} ${styles.porch}`}>
        <div className={styles.door}>
          <img src="/drawings/door.svg" width={398} height={608} alt="" />
          <span aria-hidden="true">welkom</span>
        </div>
        <div className={styles.bells}>
          <h1>{verstuurd ? 'Ding dong!' : 'Bel gerust aan'}</h1>
          {verstuurd ? (
            <div className={styles.plate}>
              <p role="status">Je bericht is binnen. We schrijven terug naar je e-mailadres.</p>
              <p>
                <Link href="/contact">Stel nog een vraag</Link>
              </p>
            </div>
          ) : (
            <>
              <p>Kies een bel en schrijf ons. Er zit een mens achter de deur.</p>
              <ContactForm />
            </>
          )}
        </div>
      </div>
      <div className={styles.cream}>
        <section aria-labelledby="wie" className={`${styles.wide} ${styles.who}`}>
          <div>
            <h2 id="wie">Wie woont hier?</h2>
            <p>De gegevens van de zaak achter Family Gazette.</p>
          </div>
          {company.ok ? (
            <Facts facts={factsOf(company.data)} />
          ) : (
            <p role="alert">We vinden onze gegevens even niet. Probeer het straks opnieuw.</p>
          )}
        </section>
      </div>
    </DoorPage>
  );
}

function factsOf({ name, address, email, phone, vatNumber }: Company) {
  const fact = (term: string, known: string | null, missing: string, value?: ReactNode) => ({
    term,
    value: known ? (value ?? known) : <Missing>{missing}</Missing>,
  });
  return [
    fact('Zaak', name, 'naam van de zaak'),
    fact('Adres', address, 'straat, nummer, gemeente'),
    fact('E-mail', email, 'e-mailadres', <a href={`mailto:${email}`}>{email}</a>),
    fact(
      'Telefoon',
      phone,
      'telefoonnummer',
      <a href={`tel:${phone?.replace(/[^+\d]/g, '')}`}>{phone}</a>,
    ),
    fact('Ondernemingsnummer (btw)', vatNumber, 'nummer'),
  ];
}
