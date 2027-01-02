import { dayOf, monthBefore, statisticPeriods, statisticsSchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { load } from '../../../../lib/family-api';
import { BakeryPage } from '../../bakery';
import styles from '../../bakery.module.css';
import { Counter, Doors, Journey, Sources, Visitors } from '../../statistics';

export const metadata: Metadata = { title: 'Vers van de dag | Family Gazette' };

/** Only for who runs the platform. Others see that nothing is there. */
export default async function StatisticsPage(props: {
  searchParams: Promise<{ weken?: string | string[] }>;
}) {
  const { weken } = await props.searchParams;
  const { weeks } = statisticPeriods.find((period) => String(period.weeks) === weken) ?? {
    weeks: 12,
  };
  const statistics = await load(`/admin/statistics?weeks=${weeks}`, statisticsSchema);
  return (
    <BakeryPage
      title="Vers van de dag"
      text="Elke week een nieuw brood. Hoe hoger, hoe meer volk over de vloer."
      back={{ href: '/beheer', label: 'Naar de sleutelkast' }}
      aside={
        <nav className={styles.periods} aria-label="Periode">
          {statisticPeriods.map((period) => (
            <Link
              key={period.weeks}
              href={`/beheer/cijfers?weken=${period.weeks}`}
              aria-current={period.weeks === weeks ? 'page' : undefined}
              scroll={false}
            >
              {period.label}
            </Link>
          ))}
        </nav>
      }
    >
      <div className={styles.wide}>
        <Visitors statistics={statistics} />
        <div className={styles.shelves}>
          <Journey statistics={statistics} />
          <Sources statistics={statistics} />
        </div>
        <Counter statistics={statistics} />
        <Doors statistics={statistics} />
        <p className={styles.toReport}>
          <Link
            href={`/beheer/cijfers/maand?maand=${monthBefore(dayOf(new Date()).slice(0, 7))}`}
            className={styles.button}
          >
            Maak het maandrapport
          </Link>
        </p>
      </div>
    </BakeryPage>
  );
}
