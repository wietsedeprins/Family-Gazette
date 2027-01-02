import { dayOf, monthBefore, reportMonth, statisticsSchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { load } from '../../../../../lib/family-api';
import { PrintButton } from '../../../../(garden)/forms';
import { StreetHeader } from '../../../../(street)/street-page';
import styles from '../../../bakery.module.css';
import { Counter, Journey, Sources, Visitors } from '../../../statistics';

export const metadata: Metadata = { title: 'Vers van de pers | Family Gazette' };

/** Further back than this nothing is kept. */
const MONTHS = 13;

/** The report of one month: one A4, in the style of the gazette. The printer of the browser makes it. */
export default async function MonthReport(props: {
  searchParams: Promise<{ maand?: string | string[] }>;
}) {
  const now = dayOf(new Date()).slice(0, 7);
  const months = Array.from({ length: MONTHS }, (_, at) => monthBefore(now, at));
  const { maand = monthBefore(now) } = await props.searchParams;
  const at = months.indexOf(String(maand));
  const month = months[at];
  if (!month) notFound();
  const statistics = await load(`/admin/statistics?month=${month}`, statisticsSchema);
  const [later, earlier] = [months[at - 1], months[at + 1]];
  return (
    <div className={styles.reading}>
      <section className={styles.tools} aria-label="Afdrukken">
        <StreetHeader back={{ href: '/beheer/cijfers', label: 'Terug naar de bakkerij' }} />
        <div className={styles.toolbar}>
          <PrintButton>Druk af of bewaar als PDF</PrintButton>
          {earlier && (
            <Link href={`/beheer/cijfers/maand?maand=${earlier}`}>{reportMonth(earlier)}</Link>
          )}
          {later && <Link href={`/beheer/cijfers/maand?maand=${later}`}>{reportMonth(later)}</Link>}
        </div>
        <p>Kies A4, zonder marges en met achtergrondkleuren.</p>
        {month === now && <p>Deze maand loopt nog, dus dit is een tussenstand.</p>}
      </section>
      <main className={styles.sheet}>
        <div className={styles.awning} />
        <h1>Vers van de pers</h1>
        <p className={styles.subtitle}>
          Maandrapport van Family Gazette, {reportMonth(month).toLowerCase()}
        </p>
        <Visitors statistics={statistics} />
        <div className={styles.lower}>
          <Journey statistics={statistics} />
          <Sources statistics={statistics} />
          <Counter statistics={statistics} />
        </div>
        <p className={styles.foot}>
          <span>Family Gazette</span>
          <span>{reportMonth(month)}</span>
        </p>
      </main>
    </div>
  );
}
