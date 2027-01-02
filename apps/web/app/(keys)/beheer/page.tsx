import {
  type AdminKey,
  adminKeyNames,
  adminTasks,
  type AdminTask,
  describeQueue,
  greeting,
} from '@fgos/contracts';
import { keyShapes } from '@fgos/design';
import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { StreetHeader } from '../../(street)/street-page';
import { loadAdminOverview } from '../../../lib/admin-api';
import { loadUser } from '../../../lib/family-api';
import { Key, SearchForm } from '../keys';
import styles from '../keys.module.css';

export const metadata: Metadata = { title: 'De sleutelkast | Family Gazette' };

const rooms: [AdminKey, href: string][] = [
  ['people', '/beheer/mensen'],
  ['families', '/beheer/families'],
  ['accounts', '/beheer/accounts'],
  ['editions', '/beheer/kranten'],
  ['printOrders', '/drukkerij'],
  ['subscriptions', '/beheer/abonnementen'],
  ['auditLogs', '/beheer/logboek'],
];
/** What is at the payment company or with the person, has no page here. */
const places: Partial<Record<AdminTask, string>> = {
  failedPrintOrders: '/drukkerij?stand=failed',
  failedEditions: '/beheer/kranten?stand=failed',
  pastDueSubscriptions: '/beheer/abonnementen?stand=past_due',
  scheduledDeletions: '/beheer/mensen?stand=leaving',
};

/** Every part of the village hangs on a hook. Others see that nothing is there. */
export default async function KeyCabinet() {
  await connection();
  const [{ counts, attention, queues }, user] = await Promise.all([
    loadAdminOverview(),
    loadUser(),
  ]);
  const tasks = adminTasks(attention);
  const urgent = new Set<AdminKey>([
    ...(attention.failedPrintOrders > 0 ? (['printOrders'] as const) : []),
    ...(attention.failedEditions > 0 ? (['editions'] as const) : []),
    ...(attention.pastDueSubscriptions > 0 ? (['subscriptions'] as const) : []),
  ]);
  return (
    <div className={styles.office}>
      <StreetHeader back={{ href: '/families', label: 'Naar je brievenbussen' }} />
      <main className={styles.wide}>
        <div className={styles.welcome}>
          <div className={styles.top}>
            <h1>
              {greeting()}, {user.displayName.split(' ')[0]}
            </h1>
            <p>Aan elk haakje hangt een deel van het dorp.</p>
          </div>
          <SearchForm action="/beheer/zoeken" label="Zoek een naam, mail of nummer" />
        </div>
        <ul className={styles.keys} aria-label="De sleutels">
          {rooms.map(([name, href], index) => (
            <li key={name}>
              <Link href={href} data-urgent={urgent.has(name) || undefined}>
                <Key
                  shape={keyShapes[index % keyShapes.length] ?? 'round'}
                  metal={index % 2 === 0 ? 'gold' : 'silver'}
                />
                <span className={styles.small}>
                  <b>{counts[name]}</b> {adminKeyNames[name]}
                </span>
              </Link>
            </li>
          ))}
          <li>
            <Link href="/beheer/cijfers">
              <Key shape={keyShapes[rooms.length % keyShapes.length] ?? 'round'} metal="silver" />
              <span className={styles.small}>
                <b>Vers</b> Cijfers
              </span>
            </Link>
          </li>
        </ul>
        <div className={styles.halves}>
          <section aria-labelledby="nodig">
            <h2 id="nodig">Dit heeft je nodig</h2>
            {tasks.length === 0 ? (
              <p>Niets. Alles hangt waar het hoort.</p>
            ) : (
              <ul className={styles.tasks}>
                {tasks.map(({ task, title, text }) => (
                  <li key={task}>
                    <div>
                      <strong>{title}</strong>
                      <span>{text}</span>
                    </div>
                    {places[task] && (
                      <Link href={places[task]} aria-label={`Bekijk: ${title}`}>
                        Bekijk
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Link href="/beheer/meekijken" className={styles.link}>
              Wie leende een sleutel van een familie?
            </Link>
          </section>
          <section aria-labelledby="vanzelf">
            <h2 id="vanzelf">Dit loopt vanzelf</h2>
            {queues ? (
              <ul className={styles.queues}>
                {queues.map(describeQueue).map(({ name, text, stuck }) => (
                  <li key={name} data-urgent={stuck || undefined}>
                    <strong>{name}</strong>
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="alert" className={styles.problem}>
                De wachtrijen antwoorden niet. Kijk of Redis draait.
              </p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
