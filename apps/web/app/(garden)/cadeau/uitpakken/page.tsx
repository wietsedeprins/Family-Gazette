import {
  describeProblem,
  familyPageSchema,
  fullDay,
  giftCodeProblems,
  monthsText,
  planPerks,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { callApi } from '../../../../lib/api';
import { putGiftAway, signInForGift } from '../../../../lib/billing-actions';
import { previewGift } from '../../../../lib/billing-api';
import { ACCESS_COOKIE } from '../../../../lib/session-cookies';
import { waitingGift } from '../../../../lib/wishes';
import { UnpackForm } from '../../forms';
import { Lawn } from '../../garden';
import styles from '../../garden.module.css';
import { Packet } from '../../packet';

export const metadata: Metadata = { title: 'Je cadeau | Family Gazette' };

export default async function UnpackGift() {
  const code = await waitingGift();
  if (!code) redirect('/cadeau');
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const [gift, families] = await Promise.all([
    previewGift(code),
    accessToken
      ? callApi('/families?limit=100', { accessToken, schema: familyPageSchema })
      : undefined,
  ]);
  if (!gift.ok) {
    return (
      <Lawn title="Dit zakje gaat niet open">
        <div className={styles.card}>
          <p role="alert">{describeProblem(gift.status, giftCodeProblems)}</p>
          <Link href="/cadeau" className={styles.button} data-pay>
            Vul een andere code in
          </Link>
        </div>
      </Lawn>
    );
  }
  const { planName, months, senderName, recipientName, message, entitlements } = gift.data;
  const own = families?.ok ? families.data.items.filter(({ role }) => role === 'family_admin') : [];
  return (
    <Lawn
      title={`Een zakje van ${senderName}`}
      text={`Voor ${recipientName}: ${monthsText(months)} ${planName}.`}
    >
      <div className={styles.giving}>
        <div className={styles.tilted}>
          <Packet text={`${monthsText(months)} bloei`} />
        </div>
        <div className={styles.card}>
          {message && (
            <blockquote className={styles.letter}>
              <p>{message}</p>
              <footer>{senderName}</footer>
            </blockquote>
          )}
          <ul className={styles.plain}>
            {planPerks(entitlements).map((perk) => (
              <li key={perk}>{perk}</li>
            ))}
          </ul>
          {!families?.ok ? (
            <form action={signInForGift.bind(null, 'uitpakken')} className={styles.fields}>
              <p>Wie beheert jullie krant? Die persoon pakt het zakje uit met een account.</p>
              <button type="submit" className={styles.button} data-pay>
                Maak een account
              </button>
              <button type="submit" name="account" value="bestaand" className={styles.link}>
                Ik heb al een account
              </button>
            </form>
          ) : own.length > 0 ? (
            <UnpackForm families={own.map(({ id, name }) => ({ id, name }))} />
          ) : (
            <>
              <p>
                Het zakje hoort bij een familie die jij beheert. Hang eerst een brievenbus op, dan
                pak je het daarna uit.
              </p>
              <Link href="/families/nieuw" className={styles.button} data-pay>
                Hang een bus op
              </Link>
            </>
          )}
          <p>Uitpakken kan tot {fullDay(gift.data.expiresAt)}. Dan begint het te bloeien.</p>
          <form action={putGiftAway}>
            <button type="submit" className={styles.link}>
              Ik pak het later uit
            </button>
          </form>
        </div>
      </div>
    </Lawn>
  );
}
