import { randomUUID } from 'node:crypto';
import { formatMoney, userSchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { callApi } from '../../../../lib/api';
import { signInForGift } from '../../../../lib/billing-actions';
import { loadPlans } from '../../../../lib/billing-api';
import { ACCESS_COOKIE } from '../../../../lib/session-cookies';
import { GiftForm } from '../../forms';
import { Lawn } from '../../garden';
import styles from '../../garden.module.css';
import { Packet } from '../../packet';

export const metadata: Metadata = {
  title: 'Geef een zakje nieuws | Family Gazette',
  description: 'Geef iemand een familiekrant cadeau. Je betaalt één keer en het stopt vanzelf.',
};

export default async function GiveGift() {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const [offer, me] = await Promise.all([
    loadPlans(),
    accessToken ? callApi('/me', { accessToken, schema: userSchema }) : undefined,
  ]);
  const plans = offer.plans.filter(({ giftPrices }) => giftPrices.length > 0);
  const from = Math.min(...plans.flatMap((plan) => plan.giftPrices.map((one) => one.amountMinor)));
  return (
    <Lawn
      {...(me?.ok && { back: { href: '/cadeaus', label: 'Wat je al gaf' } })}
      title="Geef een zakje nieuws"
      text="Een krant op papier, elke maand in de bus. De familie schrijft, jij betaalt één keer en daarna stopt het vanzelf."
    >
      {plans.length === 0 ? (
        <div className={styles.card}>
          <p>Op dit moment kun je geen cadeau geven.</p>
        </div>
      ) : me?.ok ? (
        <GiftForm
          plans={plans}
          currency={offer.currency}
          formKey={randomUUID()}
          senderName={me.data.displayName}
        />
      ) : (
        <div className={styles.giving}>
          <div className={styles.tilted}>
            <Packet text={`vanaf ${formatMoney(from, offer.currency)}`} />
          </div>
          <form action={signInForGift.bind(null, 'geven')} className={styles.card}>
            <h2>Van wie komt het?</h2>
            <p>
              Met een account vind je de bon altijd terug, en zie je of het zakje al uitgepakt is.
              Je hebt zelf geen familiekrant nodig.
            </p>
            <button type="submit" className={styles.button} data-pay>
              Maak een account
            </button>
            <button type="submit" name="account" value="bestaand" className={styles.link}>
              Ik heb al een account
            </button>
          </form>
        </div>
      )}
      <p className={styles.after}>
        <Link href="/cadeau">Heb je er zelf een gekregen? Pak het uit.</Link>
      </p>
    </Lawn>
  );
}
