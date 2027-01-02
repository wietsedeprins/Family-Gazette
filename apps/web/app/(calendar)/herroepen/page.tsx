import {
  calendarLeaf,
  calendarLeaves,
  daysLeftText,
  dayText,
  paymentName,
  type Purchase,
  purchasePageSchema,
  todayInBelgium,
  userSchema,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { callApi } from '../../../lib/api';
import { ACCESS_COOKIE } from '../../../lib/session-cookies';
import { Calendar, Leaves } from '../calendar';
import styles from '../calendar.module.css';
import { Withdrawing } from './withdrawing';

export const metadata: Metadata = { title: 'Een aankoop herroepen | Family Gazette' };

type Open = Purchase & { lastDay: string };
const isOpen = (purchase: Purchase): purchase is Open =>
  purchase.canWithdraw && purchase.lastDay !== null;

/** Who is signed in, and what they can still withdraw from. Nobody has to be. */
async function loadVisitor() {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return undefined;
  const [user, purchases] = await Promise.all([
    callApi('/me', { accessToken, schema: userSchema }),
    callApi('/me/purchases?limit=50', { accessToken, schema: purchasePageSchema }),
  ]);
  // The form works without all this, so a failure here must not stand in anybody's way.
  return {
    user: user.ok ? user.data : undefined,
    open: purchases.ok ? purchases.data.items.filter(isOpen) : [],
  };
}

export default async function WithdrawPage(props: {
  searchParams: Promise<{ aankoop?: string | string[] }>;
}) {
  const [{ aankoop }, visitor] = await Promise.all([props.searchParams, loadVisitor()]);
  const asked = typeof aankoop === 'string' ? aankoop.slice(0, 200) : undefined;
  const open = visitor?.open ?? [];
  const chosen = asked ? open.find(({ receiptNumber }) => receiptNumber === asked) : open[0];
  const others = open.filter((purchase) => purchase !== chosen);
  const today = todayInBelgium();
  const leaf = calendarLeaf(today);
  const values = {
    name: visitor?.user?.displayName ?? '',
    email: visitor?.user?.email ?? '',
    purchase: chosen?.receiptNumber ?? asked ?? '',
  };
  return (
    <Withdrawing
      // Another purchase starts another form.
      key={values.purchase}
      values={values}
      signedIn={visitor?.user !== undefined}
      today={leaf}
      calendar={
        chosen ? (
          <Calendar
            head={leaf.month}
            number={leaf.number}
            foot={daysLeftText(chosen.lastDay, today)}
          />
        ) : (
          <Calendar head="bedenktijd" number="14" foot="dagen" />
        )
      }
    >
      <section className={styles.days} aria-labelledby="dagen">
        <div className={styles.wide}>
          {chosen ? (
            <>
              <h2 id="dagen">Tot en met {dayText(chosen.lastDay)} kan het nog</h2>
              <p>
                {paymentName(chosen)}
                {chosen.forName && `, voor ${chosen.forName}`}. Betaald op {dayText(chosen.paidOn)},{' '}
                {daysLeftText(chosen.lastDay, today)}.
              </p>
              <Leaves leaves={calendarLeaves(chosen, today)} />
            </>
          ) : (
            <>
              <h2 id="dagen">Veertien dagen, vanaf de dag na je aankoop</h2>
              <Leaves
                leaves={Array.from({ length: 14 }, (_, day) => ({
                  number: String(day + 1),
                  torn: false,
                }))}
              />
            </>
          )}
          {others.length > 0 && (
            <>
              <h3>Gaat het over iets anders?</h3>
              <ul>
                {others.map((purchase) => (
                  <li key={purchase.id}>
                    <Link href={`/herroepen?aankoop=${purchase.receiptNumber}`}>
                      {paymentName(purchase)}
                      {purchase.forName && `, voor ${purchase.forName}`}
                    </Link>{' '}
                    tot en met {dayText(purchase.lastDay)}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p>
            <Link href="/herroepen/formulier">Liever op papier? Print het formulier</Link>
          </p>
        </div>
      </section>
    </Withdrawing>
  );
}
