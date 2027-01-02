import type { Metadata } from 'next';
import Link from 'next/link';
import { loadPlans } from '../../../lib/billing-api';
import { Beds, intervalOf } from '../garden';
import styles from '../garden.module.css';

export const metadata: Metadata = { title: 'Abonnementen | Family Gazette' };

/** What it costs, for who is not with us yet. */
export default async function Plans(props: { searchParams: Promise<{ per?: string | string[] }> }) {
  const [{ per }, offer] = await Promise.all([props.searchParams, loadPlans()]);
  return (
    <Beds
      back={{ href: '/cadeau/geven', label: 'Geef het cadeau' }}
      path="/abonnementen"
      offer={offer}
      interval={intervalOf(per)}
    >
      {({ name }) => (
        <Link
          href="/account-maken"
          className={styles.button}
          aria-label={`Begin jullie krant met ${name}`}
        >
          Begin jullie krant
        </Link>
      )}
    </Beds>
  );
}
