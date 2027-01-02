import { randomUUID } from 'node:crypto';
import { describeQuote } from '@fgos/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadPlans, loadQuote, loadSubscription } from '../../../../../../lib/billing-api';
import { PlanButton } from '../../../../forms';
import { Beds, intervalOf } from '../../../../garden';
import styles from '../../../../garden.module.css';

export const metadata: Metadata = { title: 'Kies een abonnement | Family Gazette' };

export default async function ChoosePlan(props: {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<{ per?: string | string[] }>;
}) {
  const [{ familyId }, { per }] = await Promise.all([props.params, props.searchParams]);
  const [overview, offer] = await Promise.all([loadSubscription(familyId), loadPlans()]);
  if (!overview.canManage) notFound();
  const interval = intervalOf(per);
  const quotes = await Promise.all(
    offer.plans.map(({ code }) => loadQuote(familyId, { planCode: code, interval })),
  );
  const middle = offer.plans[Math.floor(offer.plans.length / 2)];
  return (
    <Beds
      back={{ href: `/families/${familyId}/abonnement`, label: 'Terug naar jullie abonnement' }}
      path={`/families/${familyId}/abonnement/kiezen`}
      offer={offer}
      interval={interval}
    >
      {(plan) => {
        const quote = quotes[offer.plans.indexOf(plan)];
        const open = quote && quote.effect !== 'none' && quote.effect !== 'refused';
        return (
          <>
            {quote && <p className={styles.quote}>{describeQuote(quote)}</p>}
            {open && (
              <PlanButton
                key={interval}
                choice={{ familyId, planCode: plan.code, interval }}
                formKey={randomUUID()}
                label={quote.effect === 'keep' ? `Houd ${plan.name}` : `Neem ${plan.name}`}
                strong={plan === middle}
              />
            )}
          </>
        );
      }}
    </Beds>
  );
}
