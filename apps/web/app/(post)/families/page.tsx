import { describeProblem, roleDescriptions, tenantPageSchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { logout } from '../../../lib/actions';
import { callApi } from '../../../lib/api';
import { ACCESS_COOKIE } from '../../../lib/session-cookies';
import styles from '../post.module.css';

export const metadata: Metadata = { title: 'Jouw brievenbussen | Family Gazette' };

export default async function FamiliesPage() {
  const result = await callApi('/tenants?limit=100', {
    accessToken: (await cookies()).get(ACCESS_COOKIE)?.value,
    schema: tenantPageSchema,
  });
  if (!result.ok && result.status === 401) redirect('/inloggen');

  return (
    <main className={styles.boxes}>
      <h1>Jouw brievenbussen</h1>
      {!result.ok ? (
        <p role="alert">{describeProblem(result.status)}</p>
      ) : (
        <>
          <p>
            {result.data.items.length > 0
              ? 'Elke bus hoort bij een familie of woonzorgorganisatie. Binnenkort lees en maak je hier jullie kranten.'
              : 'Er hangt nog geen bus. Hang de eerste op voor je familie.'}
          </p>
          <ul className={styles.row}>
            {result.data.items.map(({ id, name, role }) => (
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
      <form action={logout}>
        <button type="submit" className={styles.textButton}>
          Uitloggen
        </button>
      </form>
    </main>
  );
}
