import { formatMoney } from '@fgos/contracts';
import type { Metadata } from 'next';
import { loadMockPayment } from '../../../../lib/billing-api';
import { MockPaymentForm } from '../../forms';
import { Lawn } from '../../garden';
import styles from '../../garden.module.css';

export const metadata: Metadata = { title: 'Proefbetaling | Family Gazette' };

/** Takes the place of the payment company, and takes no money. Production has none of this. */
export default async function MockPayment(props: { params: Promise<{ mockPaymentId: string }> }) {
  const id = decodeURIComponent((await props.params).mockPaymentId);
  const payment = await loadMockPayment(id);
  return (
    <Lawn title="Proefbetaling" text="Dit is om te proberen. Er gaat geen echt geld weg.">
      <div className={styles.card}>
        <h2>{formatMoney(payment.amountMinor, payment.currency)}</h2>
        <p>{payment.description}</p>
        {payment.recurring && <p>De volgende keren gaan vanzelf, tot iemand het stopzet.</p>}
        {payment.status === 'pending' ? (
          <MockPaymentForm id={id} recurring={payment.recurring} />
        ) : (
          <>
            <p>Deze proefbetaling is al afgerond.</p>
            {payment.returnUrl && (
              <a href={payment.returnUrl} className={styles.button} data-pay>
                Ga terug
              </a>
            )}
          </>
        )}
      </div>
    </Lawn>
  );
}
