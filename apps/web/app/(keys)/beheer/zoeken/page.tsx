import { adminKeyNames } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { adminLists, loadAdminOverview } from '../../../../lib/admin-api';
import { OfficePage, Rows, SearchForm } from '../../keys';
import styles from '../../keys.module.css';

export const metadata: Metadata = { title: 'Zoeken | Family Gazette' };

const MOST = 5;
const places = [
  ['mensen', adminKeyNames.people],
  ['families', adminKeyNames.families],
  ['accounts', adminKeyNames.accounts],
] as const;

/** One question for everything that has a name. */
export default async function SearchPage(props: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q: asked } = await props.searchParams;
  const q = typeof asked === 'string' ? asked.trim().slice(0, 254) : '';
  // Without a question nothing below asks whether this person may be here.
  if (q === '') await loadAdminOverview();
  const found = await Promise.all(
    q === '' ? [] : places.map(([list]) => adminLists[list]({ q, limit: MOST })),
  );
  return (
    <OfficePage title="Zoeken" back={{ href: '/beheer', label: 'Naar de sleutelkast' }}>
      <SearchForm action="/beheer/zoeken" label="Zoek een naam, mail of nummer" value={q} />
      {q !== '' && found.every(({ items }) => items.length === 0) && (
        <p>
          Niets gevonden. Een e-mailadres moet volledig zijn, zoals lotte@voorbeeld.be, want een
          stukje ervan zoeken we niet.
        </p>
      )}
      {found.map(({ items, nextCursor }, index) => {
        const [list, label] = places[index] ?? places[0];
        return (
          items.length > 0 && (
            <section key={list} className={styles.found}>
              <h2>{label}</h2>
              <Rows items={items} label={label} />
              {nextCursor && (
                <Link href={`/beheer/${list}?${new URLSearchParams({ q })}`}>
                  Meer in {label.toLowerCase()}
                </Link>
              )}
            </section>
          )
        );
      })}
    </OfficePage>
  );
}
