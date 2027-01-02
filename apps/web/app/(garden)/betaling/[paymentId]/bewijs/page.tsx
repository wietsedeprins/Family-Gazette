import { formatMoney, fullDay, paymentName } from '@fgos/contracts';
import type { Metadata } from 'next';
import { loadPayment, loadReceipt } from '../../../../../lib/billing-api';
import { StreetHeader } from '../../../../(street)/street-page';
import { PrintButton } from '../../../forms';
import styles from '../../../voucher.module.css';

export const metadata: Metadata = { title: 'Betaalbewijs | Family Gazette' };

const percent = new Intl.NumberFormat('nl-BE', { style: 'percent', maximumFractionDigits: 2 });

export default async function ReceiptPage(props: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await props.params;
  const [receipt, { familyId, giftId }] = await Promise.all([
    loadReceipt(paymentId),
    loadPayment(paymentId),
  ]);
  const { seller, buyer, currency, netMinor, vatMinor, creditMinor, amountMinor } = receipt;
  const money = (minor: number) => formatMoney(minor, currency);
  const rows = [
    ...(creditMinor > 0
      ? [
          ['Prijs', money(amountMinor + creditMinor)],
          ['Wat al betaald was', `− ${money(creditMinor)}`],
        ]
      : []),
    ['Zonder btw', money(netMinor)],
    [
      `Btw ${percent.format(receipt.vatRateBasisPoints / 10_000)} (${receipt.vatCountry})`,
      money(vatMinor),
    ],
  ];
  return (
    <main className={styles.page}>
      <div className={styles.bar}>
        <StreetHeader
          back={
            giftId
              ? { href: `/cadeaus/${giftId}`, label: 'Terug naar het zakje' }
              : {
                  href: familyId ? `/families/${familyId}/abonnement` : '/families',
                  label: 'Terug',
                }
          }
        />
        <div>
          <PrintButton>Print het bewijs</PrintButton>
        </div>
      </div>
      <article className={styles.sheet} data-receipt>
        <div className={styles.edge} />
        <div className={styles.receipt}>
          <h1>Betaalbewijs</h1>
          <p>
            Nummer {receipt.number}
            <br />
            Betaald op {fullDay(receipt.paidAt)}
          </p>
          {receipt.refundedAt && (
            <p>
              <strong>Terugbetaald op {fullDay(receipt.refundedAt)}</strong>
            </p>
          )}
          <div className={styles.parties}>
            <address>
              <strong>{seller.name}</strong>
              {seller.address && <span>{seller.address}</span>}
              {seller.vatNumber && <span>Btw-nummer {seller.vatNumber}</span>}
            </address>
            {buyer && (
              <address>
                <strong>{buyer.name}</strong>
                <span>{buyer.email}</span>
              </address>
            )}
          </div>
          <h2>{paymentName(receipt)}</h2>
          <dl>
            {rows.map(([label, amount]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{amount}</dd>
              </div>
            ))}
            <div data-total>
              <dt>Betaald</dt>
              <dd>{money(amountMinor)}</dd>
            </div>
          </dl>
        </div>
      </article>
    </main>
  );
}
