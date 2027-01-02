import { suggestPeriod } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadReceivers } from '../../../../../../lib/edition-api';
import { loadFamily } from '../../../../../../lib/family-api';
import { EditionForm } from '../../../../forms';
import { Awning, KioskPage } from '../../../../kiosk';
import styles from '../../../../kiosk.module.css';

export const metadata: Metadata = { title: 'Een nieuwe krant | Family Gazette' };

const day = (value: string | string[] | undefined) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;

export default async function NewEdition(props: {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<Partial<Record<'voor' | 'soort' | 'van' | 'tot', string | string[]>>>;
}) {
  const [{ familyId }, query] = await Promise.all([props.params, props.searchParams]);
  const family = await loadFamily(familyId);
  const makes = family.role === 'family_admin' || family.role === 'editor';
  if (!makes || family.status === 'archived') notFound();
  const receivers = await loadReceivers(family.id);
  const type = query.soort === 'jaarboek' ? 'yearbook' : 'gazette';
  const chosen = receivers.find(({ id }) => id === query.voor) ?? receivers[0];
  const suggested = suggestPeriod(type, family.createdAt);
  const [from, to] = [day(query.van), day(query.tot)];
  const base = `/families/${family.id}`;

  return (
    <KioskPage
      title={type === 'yearbook' ? 'Een nieuw jaarboek' : 'Een nieuwe krant'}
      text="We maken bladzijden van alles wat in die dagen aan de waslijn hangt. Jij leest ze na voor er iets gedrukt wordt."
      back={{ href: `${base}/kiosk`, label: 'Naar de kiosk' }}
    >
      <Awning />
      <div className={styles.stand}>
        <div className={styles.desk}>
          <img src="/drawings/kiosk.svg" width={420} height={460} alt="" />
          {chosen ? (
            <div className={styles.paper}>
              <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
              <EditionForm
                familyId={family.id}
                type={type}
                receivers={receivers}
                values={{
                  recipientId: chosen.id,
                  periodStart: from ?? suggested.periodStart,
                  periodEnd: to ?? suggested.periodEnd,
                }}
              />
              <p>
                Vertalingen en voorstellen voor de opmaak keur je vooraf goed bij{' '}
                <Link href={`${base}/krant/${chosen.id}`}>Krant klaarmaken</Link>.
              </p>
            </div>
          ) : (
            <div className={styles.paper}>
              <p>
                Er staat nog geen huis in jullie straat.{' '}
                <Link href={base}>Voeg eerst iemand toe die de krant mag krijgen.</Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </KioskPage>
  );
}
