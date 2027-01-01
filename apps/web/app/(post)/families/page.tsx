import {
  describeProblem,
  familyPageSchema,
  ownFamilyRoleDescriptions,
  roleDescriptions,
  tenantPageSchema,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { logout } from '../../../lib/actions';
import { callAsUser } from '../../../lib/family-api';
import styles from '../post.module.css';

export const metadata: Metadata = { title: 'Jouw brievenbussen | Family Gazette' };

export default async function FamiliesPage() {
  const [families, archived, tenants] = await Promise.all([
    callAsUser('/families?limit=100', familyPageSchema),
    callAsUser('/families?limit=100&status=archived', familyPageSchema),
    callAsUser('/tenants?limit=100', tenantPageSchema),
  ]);
  // A family has a street of its own. A care organization gets its pages in a later sprint.
  const organizations = tenants.ok
    ? tenants.data.items.filter(({ type }) => type === 'care_organization')
    : [];

  return (
    <main className={styles.boxes}>
      <h1>Jouw brievenbussen</h1>
      {!families.ok || !tenants.ok ? (
        <p role="alert">{describeProblem(families.ok ? undefined : families.status)}</p>
      ) : (
        <>
          <p>
            {families.data.items.length + organizations.length > 0
              ? 'Elke bus hoort bij een familie of woonzorgorganisatie. Open de bus van je familie om te zien wie de krant krijgt.'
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
            {organizations.map(({ id, name, role }) => (
              <li key={id} className={styles.box}>
                <h2>{name}</h2>
                <span>{roleDescriptions[role]}</span>
              </li>
            ))}
            <li>
              <Link href="/families/nieuw" className={styles.hang}>
                Hang een nieuwe bus op
              </Link>
            </li>
          </ul>
        </>
      )}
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
