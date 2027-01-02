import {
  describeOwnWork,
  describeProblem,
  familyPageSchema,
  organizationPageSchema,
  ownFamilyRoleDescriptions,
  tenantPageSchema,
  userSchema,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { askConfirmation, logout } from '../../../lib/actions';
import { callAsUser } from '../../../lib/family-api';
import { ActionButton } from '../../(street)/action-button';
import styles from '../post.module.css';

export const metadata: Metadata = { title: 'Jouw brievenbussen | Family Gazette' };

export default async function FamiliesPage(props: {
  searchParams: Promise<{ post?: string | string[] }>;
}) {
  const mailed = (await props.searchParams).post === 'verstuurd';
  const [user, families, archived, organizations, tenants] = await Promise.all([
    callAsUser('/me', userSchema),
    callAsUser('/families?limit=100', familyPageSchema),
    callAsUser('/families?limit=100&status=archived', familyPageSchema),
    callAsUser('/organizations?limit=100', organizationPageSchema),
    callAsUser('/tenants?limit=100', tenantPageSchema),
  ]);
  const company = tenants.ok
    ? tenants.data.items.find(({ type }) => type === 'platform')
    : undefined;
  const runs = company?.role === 'owner' || company?.role === 'admin';
  return (
    <main className={styles.boxes}>
      <h1>Jouw brievenbussen</h1>
      {user.ok && !user.data.emailConfirmed && (
        <section className={styles.confirm} aria-labelledby="adres">
          <h2 id="adres">Klopt je e-mailadres?</h2>
          {mailed ? (
            <p role="status">Er is een mail onderweg naar {user.data.email}. Open de link erin.</p>
          ) : (
            <>
              <p>
                We stuurden een mail naar {user.data.email}. Open de link erin, dan kunnen we je
                helpen als je ooit je wachtwoord vergeet.
              </p>
              <ActionButton action={askConfirmation} label="Stuur de mail opnieuw" />
            </>
          )}
        </section>
      )}
      {!families.ok || !organizations.ok ? (
        <p role="alert">{describeProblem(families.ok ? undefined : families.status)}</p>
      ) : (
        <>
          <p>
            {families.data.items.length + organizations.data.items.length > 0
              ? 'Elke bus hoort bij een familie of woonzorgorganisatie. Open een bus om te zien wie de krant krijgt.'
              : 'Er hangt nog geen bus. Hang de eerste op voor je familie.'}
          </p>
          <ul className={styles.row}>
            {families.data.items.map(({ id, name, role }) => (
              <li key={id} className={styles.box}>
                <h2>
                  <Link href={`/families/${id}`}>{name}</Link>
                </h2>
                <span>{ownFamilyRoleDescriptions[role]}</span>
              </li>
            ))}
            {organizations.data.items.map(({ id, legalName, role }) => (
              <li key={id} className={styles.box}>
                <h2>
                  <Link href={`/organisaties/${id}`}>{legalName}</Link>
                </h2>
                <span>{describeOwnWork(role)}</span>
              </li>
            ))}
            {company && (
              <li className={styles.box}>
                <h2>
                  <Link href="/drukkerij">De drukkerij</Link>
                </h2>
                <span>Jij houdt het vertrekbord bij</span>
              </li>
            )}
            {runs && (
              <li className={styles.box}>
                <h2>
                  <Link href="/beheer">De sleutelkast</Link>
                </h2>
                <span>Jij waakt over het dorp</span>
              </li>
            )}
            <li>
              <Link href="/families/nieuw" className={styles.hang}>
                Hang een nieuwe bus op
              </Link>
            </li>
          </ul>
        </>
      )}
      <p className={styles.gifts}>
        <Link href="/cadeau/geven">Geef iemand een zakje nieuws</Link>
        <Link href="/cadeau">Ik kreeg een zakje</Link>
        <Link href="/gegevens">Jouw gegevens</Link>
      </p>
      {archived.ok && archived.data.items.length > 0 && (
        <details className={styles.archive}>
          <summary>Opgeheven families</summary>
          <ul>
            {archived.data.items.map(({ id, name }) => (
              <li key={id}>
                <Link href={`/families/${id}`}>{name}</Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      <form action={logout}>
        <button type="submit" className={styles.textButton}>
          Uitloggen
        </button>
      </form>
    </main>
  );
}
