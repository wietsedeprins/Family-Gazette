import { fullDay, monthsText } from '@fgos/contracts';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { loadGift } from '../../../../../lib/billing-api';
import { StreetHeader } from '../../../../(street)/street-page';
import { PrintButton } from '../../../forms';
import styles from '../../../voucher.module.css';

export const metadata: Metadata = { title: 'Cadeaubon | Family Gazette' };

/** One sheet of A4 to give away: the front of a packet of seeds. */
export default async function Voucher({ params }: { params: Promise<{ giftId: string }> }) {
  const gift = await loadGift((await params).giftId);
  if (!gift.code || !gift.expiresAt) notFound();
  const site = (await headers()).get('host') ?? 'familygazette.be';
  const period = monthsText(gift.months).replace(/^./, (first) => first.toUpperCase());
  return (
    <main className={styles.page}>
      <div className={styles.bar}>
        <StreetHeader back={{ href: `/cadeaus/${gift.id}`, label: 'Terug naar het zakje' }} />
        <div>
          <PrintButton>Print de bon</PrintButton>
          <p>Kies A4, zonder marges en met achtergrondkleuren.</p>
        </div>
      </div>
      <article className={styles.sheet}>
        <div className={styles.edge} />
        <h1>Familienieuws</h1>
        <p className={styles.term}>
          {period} bloei, voor {gift.recipientName}
        </p>
        <img src="/drawings/flowers.svg" width={682} height={440} alt="" />
        <div className={styles.letter} data-long={gift.message.length > 200 || undefined}>
          <p>{gift.message || 'Veel plezier met al het nieuws van de familie.'}</p>
          <p>{gift.senderName}</p>
        </div>
        <div className={styles.soil}>
          <p>
            Ga naar <strong>{site}/cadeau</strong> en vul deze code in, vóór{' '}
            {fullDay(gift.expiresAt)}:
          </p>
          <p className={styles.code}>{gift.code}</p>
        </div>
      </article>
    </main>
  );
}
