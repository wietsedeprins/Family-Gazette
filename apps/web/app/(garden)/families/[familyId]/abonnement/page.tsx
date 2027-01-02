import { randomUUID } from 'node:crypto';
import {
  billingDay,
  describeSubscription,
  formatMoney,
  paymentName,
  paymentStatusTexts,
  planPerks,
  planUsage,
  subscriptionTitle,
  withdrawLabel,
} from '@fgos/contracts';
import { plantOf } from '@fgos/design';
import type { Metadata } from 'next';
import Link from 'next/link';
import { stopPlan } from '../../../../../lib/billing-actions';
import { loadPayments, loadPlans, loadSubscription } from '../../../../../lib/billing-api';
import { loadFamily } from '../../../../../lib/family-api';
import { ActionButton } from '../../../../(street)/action-button';
import { PlanButton } from '../../../forms';
import { Bed } from '../../../garden';
import styles from '../../../garden.module.css';

export const metadata: Metadata = { title: 'Jullie abonnement | Family Gazette' };

/** What grows in the garden of one family. Only who pays sees the payments. */
export default async function Subscription(props: {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<{ uitgepakt?: string | string[]; vanaf?: string | string[] }>;
}) {
  const [{ familyId }, { uitgepakt, vanaf }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);
  const [family, overview, offer] = await Promise.all([
    loadFamily(familyId),
    loadSubscription(familyId),
    loadPlans(),
  ]);
  const { subscription, canManage, canRedeem, entitlements } = overview;
  const payments = canManage
    ? await loadPayments(family.id, typeof vanaf === 'string' ? vanaf : undefined)
    : undefined;
  const path = `/families/${family.id}/abonnement`;
  const codes = offer.plans.map(({ code }) => code);
  const due = subscription?.status === 'past_due' ? subscription.renewal : null;
  return (
    <Bed
      back={{ href: `/families/${family.id}`, label: `Naar de straat van ${family.name}` }}
      title={subscriptionTitle(overview)}
      text={describeSubscription(overview)}
      plant={plantOf(codes, subscription?.planCode)}
      notice={uitgepakt !== undefined && subscription !== null && 'Het zakje is uitgepakt.'}
    >
      <div className={styles.columns}>
        <section aria-labelledby="inhoud">
          <h2 id="inhoud">Wat jullie hebben</h2>
          <ul className={styles.plain}>
            {planPerks(entitlements).map((perk) => (
              <li key={perk}>{perk}</li>
            ))}
          </ul>
          <h3>Al gebruikt</h3>
          <dl className={styles.rows}>
            {planUsage(overview).map(({ label, text }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="tuinieren">
          {payments ? (
            <>
              <h2 id="tuinieren">Betalingen</h2>
              {payments.items.length === 0 && <p>Er is nog niets betaald.</p>}
              <ul className={styles.rows} aria-label="Betalingen">
                {payments.items.map((payment) => {
                  const day = billingDay(payment.paidAt ?? payment.createdAt);
                  const amount = formatMoney(payment.amountMinor, payment.currency);
                  return (
                    <li key={payment.id}>
                      <span>
                        {day}
                        <small>{paymentName(payment)}</small>
                      </span>
                      <span>{paymentStatusTexts[payment.status]}</span>
                      {payment.receiptNumber ? (
                        <Link
                          href={`/betaling/${payment.id}/bewijs`}
                          aria-label={`Betaalbewijs van ${day}, ${amount}`}
                        >
                          {amount}
                        </Link>
                      ) : payment.checkoutUrl ? (
                        <a
                          href={payment.checkoutUrl}
                          aria-label={`Ga verder met betalen: ${amount}, ${paymentName(payment)}`}
                        >
                          {amount}
                        </a>
                      ) : (
                        <span>{amount}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
              {payments.nextCursor && (
                <Link href={`${path}?vanaf=${payments.nextCursor}`}>Oudere betalingen</Link>
              )}
              {due && (
                <PlanButton
                  choice={{
                    familyId: family.id,
                    planCode: due.planCode,
                    interval: due.interval,
                  }}
                  formKey={randomUUID()}
                  label={`Betaal ${formatMoney(due.amountMinor, subscription?.currency ?? 'EUR')}`}
                  strong
                />
              )}
              <Link href={`${path}/kiezen`} className={styles.button} data-strong={!due}>
                {subscription ? 'Kies een ander abonnement' : 'Kies een abonnement'}
              </Link>
              {subscription?.renewal && (
                <details className={styles.ask}>
                  <summary>Zet het abonnement stop</summary>
                  <p>
                    {due
                      ? 'Dan stopt het meteen, en je betaalt niets meer.'
                      : `Dan houden jullie alles tot ${billingDay(subscription.currentPeriodEnd)}. Daarna betaal je niets meer.`}{' '}
                    Jullie berichten, foto’s en kranten blijven bewaard.
                  </p>
                  <ActionButton action={stopPlan.bind(null, family.id)} label="Ja, zet het stop" />
                </details>
              )}
              {payments.items.length > 0 && <Link href="/herroepen">{withdrawLabel}</Link>}
            </>
          ) : (
            <>
              <h2 id="tuinieren">Wie tuiniert</h2>
              <p>Wie het account van de familie beheert, kiest het abonnement en betaalt het.</p>
            </>
          )}
          {canRedeem && (
            <p>
              <Link href="/cadeau">Ik heb een zakje gekregen</Link>
            </p>
          )}
        </section>
      </div>
    </Bed>
  );
}
