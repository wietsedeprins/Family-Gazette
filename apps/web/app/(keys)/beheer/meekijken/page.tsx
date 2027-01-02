import { clockTime, timeSpan } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '../../../(street)/action-button';
import { returnKey } from '../../../../lib/admin-actions';
import { loadSupport } from '../../../../lib/admin-api';
import { OfficePage } from '../../keys';
import styles from '../../keys.module.css';

export const metadata: Metadata = { title: 'Geleende sleutels | Family Gazette' };

export default async function BorrowedPage(props: {
  searchParams: Promise<{ na?: string | string[] }>;
}) {
  const { na } = await props.searchParams;
  const cursor = typeof na === 'string' ? na : undefined;
  const { items, nextCursor } = await loadSupport(cursor);
  return (
    <OfficePage
      title="Geleende sleutels"
      text="Wie keek mee bij welke familie, en waarom. De familie ziet dit ook."
      back={{ href: '/beheer', label: 'Naar de sleutelkast' }}
    >
      {items.length === 0 ? (
        <p>Niemand leende een sleutel.</p>
      ) : (
        <ul className={styles.rows} aria-label="Geleende sleutels">
          {items.map((access) => (
            <li key={access.id}>
              <div>
                <b>{access.familyName}</b>
                <p>
                  {access.operatorName}, {timeSpan(access)}
                </p>
                <p>“{access.reason}”</p>
              </div>
              {access.active && <strong>Open tot {clockTime(access.endsAt)} uur</strong>}
              {access.active && access.mine && (
                // A look is a line in the log, so it waits for a click.
                <Link href={`/beheer/meekijken/${access.id}`} prefetch={false}>
                  Kijk verder
                </Link>
              )}
              {access.active && (
                <ActionButton
                  action={returnKey.bind(null, access.id)}
                  label="Hang terug"
                  description={`Hang terug: de sleutel van ${access.familyName}`}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {(cursor || nextCursor) && (
        <p className={styles.more}>
          {cursor && <Link href="/beheer/meekijken">Naar de nieuwste</Link>}
          {nextCursor && <Link href={`/beheer/meekijken?na=${nextCursor}`}>Ouder</Link>}
        </p>
      )}
    </OfficePage>
  );
}
