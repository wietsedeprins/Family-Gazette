import { formatMoney, isPaying, paymentName } from '@fgos/contracts';
import { plantOf } from '@fgos/design';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadPayment, loadPlans } from '../../../../lib/billing-api';
import { Waiting } from '../../../(signs)/waiting';
import { Bed } from '../../garden';
import styles from '../../garden.module.css';

export const metadata: Metadata = { title: 'Je betaling | Family Gazette' };

const endings = {
  paid: ['Het is geplant', 'De betaling is gelukt.'],
  waiting: [
    'Nog even geduld',
    'We wachten op bericht van de betaalpartner. Deze pagina kijkt zelf.',
  ],
  failed: ['Dit lukte niet', 'De betaling mislukte. Er is niets betaald en er verandert niets.'],
  cancelled: [
    'Niets geplant',
    'Je brak de betaling af. Er is niets betaald en er verandert niets.',
  ],
  refunded: ['Terugbetaald', 'Dit bedrag kreeg je terug.'],
} as const;

/** Where the payment company sends people back to. What it says itself is never believed here. */
export default async function PaymentResult(props: { params: Promise<{ paymentId: string }> }) {
  const [payment, offer] = await Promise.all([
    loadPayment((await props.params).paymentId),
    loadPlans(),
  ]);
  const { familyId, giftId, status, planName } = payment;
  const waiting = isPaying(payment);
  const [title, text] =
    endings[status === 'pending' || status === 'authorized' ? 'waiting' : status];
  const home = giftId
    ? { href: `/cadeaus/${giftId}`, label: 'Naar het zakje' }
    : familyId
      ? { href: `/families/${familyId}/abonnement`, label: 'Naar jullie abonnement' }
      : { href: '/families', label: 'Naar mijn brievenbussen' };
  const again = giftId ? '/cadeau/geven' : familyId && `/families/${familyId}/abonnement/kiezen`;
  const code = offer.plans.find(({ name }) => name === planName)?.code;
  return (
    <Bed
      back={{ href: '/families', label: 'Mijn brievenbussen' }}
      title={title}
      text={text}
      plant={
        status === 'paid'
          ? plantOf(
              offer.plans.map((plan) => plan.code),
              code,
            )
          : 'sprout'
      }
    >
      {waiting && <Waiting />}
      <div className={styles.narrow}>
        <h2>{formatMoney(payment.amountMinor, payment.currency)}</h2>
        <p>{paymentName(payment)}</p>
        {(status === 'failed' || status === 'cancelled') && again && (
          <Link href={again} className={styles.button} data-strong>
            Probeer het opnieuw
          </Link>
        )}
        {waiting && payment.checkoutUrl && (
          <a href={payment.checkoutUrl} className={styles.button} data-strong>
            Ga verder met betalen
          </a>
        )}
        <Link href={home.href} className={styles.button} data-strong={status === 'paid'}>
          {home.label}
        </Link>
        {payment.receiptNumber && (
          <Link href={`/betaling/${payment.id}/bewijs`}>Bekijk het betaalbewijs</Link>
        )}
      </div>
    </Bed>
  );
}
