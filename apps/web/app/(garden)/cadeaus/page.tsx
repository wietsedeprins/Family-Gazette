import { describeGift, monthsText } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadGifts } from '../../../lib/billing-api';
import { Lawn } from '../garden';
import styles from '../garden.module.css';

export const metadata: Metadata = { title: 'Wat je al gaf | Family Gazette' };

export default async function Gifts(props: {
  searchParams: Promise<{ vanaf?: string | string[] }>;
}) {
  const { vanaf } = await props.searchParams;
  const { items, nextCursor } = await loadGifts(typeof vanaf === 'string' ? vanaf : undefined);
  return (
    <Lawn back={{ href: '/families', label: 'Mijn brievenbussen' }} title="Wat je al gaf">
      <div className={styles.card}>
        {items.length === 0 && <p>Je gaf nog geen zakje nieuws.</p>}
        <ul className={styles.gifts}>
          {items.map((gift) => (
            <li key={gift.id}>
              <Link href={`/cadeaus/${gift.id}`}>{gift.recipientName}</Link>
              <span>
                {gift.planName}, {monthsText(gift.months)}
              </span>
              <span>{describeGift(gift)}</span>
            </li>
          ))}
        </ul>
        {nextCursor && <Link href={`/cadeaus?vanaf=${nextCursor}`}>Oudere zakjes</Link>}
        <Link href="/cadeau/geven" className={styles.button} data-pay>
          Geef een zakje nieuws
        </Link>
      </div>
    </Lawn>
  );
}
