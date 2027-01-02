import { describeGift, monthsText, withdrawLabel } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadGift, loadPayment } from '../../../../lib/billing-api';
import { Lawn } from '../../garden';
import styles from '../../garden.module.css';
import { Packet } from '../../packet';

export const metadata: Metadata = { title: 'Je zakje | Family Gazette' };

export default async function GiftPage({ params }: { params: Promise<{ giftId: string }> }) {
  const gift = await loadGift((await params).giftId);
  const payment = gift.paymentId ? await loadPayment(gift.paymentId) : undefined;
  return (
    <Lawn
      back={{ href: '/cadeaus', label: 'Wat je al gaf' }}
      title={`Een zakje voor ${gift.recipientName}`}
      text={`${monthsText(gift.months)} ${gift.planName}`.replace(/^./, (first) =>
        first.toUpperCase(),
      )}
    >
      <div className={styles.giving}>
        <div className={styles.tilted}>
          <Packet text={`${monthsText(gift.months)} bloei`} />
        </div>
        <div className={styles.card}>
          <p>{describeGift(gift)}</p>
          {gift.code && (
            <>
              <p>
                De code
                <strong className={styles.code}>{gift.code}</strong>
              </p>
              <p>Wie de code heeft, kan het zakje uitpakken. Geef ze alleen aan wie het krijgt.</p>
              <Link href={`/cadeaus/${gift.id}/bon`} className={styles.button} data-pay>
                Bekijk en print de bon
              </Link>
            </>
          )}
          {gift.status === 'pending' && payment?.checkoutUrl && (
            <a href={payment.checkoutUrl} className={styles.button} data-pay>
              Ga verder met betalen
            </a>
          )}
          {payment?.receiptNumber && (
            <Link href={`/betaling/${payment.id}/bewijs`}>Bekijk het betaalbewijs</Link>
          )}
          {payment?.status === 'paid' && (
            <Link href={`/herroepen?aankoop=${payment.receiptNumber}`}>{withdrawLabel}</Link>
          )}
        </div>
      </div>
    </Lawn>
  );
}
