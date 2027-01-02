import { randomUUID } from 'node:crypto';
import {
  describeOrder,
  editionName,
  noPrintsLeft,
  printHeadline,
  printsLeft,
  productionGroupNames,
  productionGroupOf,
  publicationName,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadSubscription } from '../../../../../../lib/billing-api';
import { findEdition } from '../../../../../../lib/edition-api';
import { loadFamily } from '../../../../../../lib/family-api';
import { loadPrintOptions, loadPrintOrders } from '../../../../../../lib/print-api';
import { StreetHeader } from '../../../../../(street)/street-page';
import { TicketForm } from '../../../../forms';
import { Journey } from '../../../../platform';
import styles from '../../../../platform.module.css';

export const metadata: Metadata = { title: 'Het perron | Family Gazette' };

/** Where a finished gazette leaves on paper: every order of it, and a ticket for the next one. */
export default async function Platform(props: {
  params: Promise<{ familyId: string; editionId: string }>;
  searchParams: Promise<{ bestelling?: string | string[] }>;
}) {
  const [{ familyId, editionId }, { bestelling }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);
  const [family, edition] = await Promise.all([
    loadFamily(familyId),
    findEdition(familyId, editionId),
  ]);
  if (!edition) notFound();
  const [orders, recipients, plan] = await Promise.all([
    loadPrintOrders(family.id, edition.id),
    edition.canPrint ? loadPrintOptions(edition.id) : [],
    loadSubscription(family.id),
  ]);
  const order =
    orders.find(({ id }) => id === bestelling) ??
    orders.find(({ status }) => status !== 'cancelled') ??
    orders[0];
  const others = orders.filter(({ id }) => id !== order?.id);
  const name = publicationName(edition);
  const book = edition.publicationType === 'yearbook';
  const ready = recipients.filter((one) => one.address && !one.openOrderId);
  const chosen = ready.find(({ id }) => id === edition.recipient.id) ?? ready[0];
  const path = `/families/${family.id}/kiosk`;

  return (
    <div className={styles.page}>
      <StreetHeader back={{ href: `${path}?krant=${edition.id}`, label: 'Terug naar de kiosk' }} />
      <main>
        <div className={styles.top}>
          <h1>{order ? printHeadline(order) : `${editionName(edition)} staat op het perron`}</h1>
          <p>
            {order
              ? describeOrder(order)
              : edition.canPrint
                ? 'Bestel een kaartje en de trein brengt ze tot in de brievenbus.'
                : 'Er is nog geen afdruk besteld.'}
          </p>
        </div>
        {order ? (
          <Journey key={order.id} order={order} />
        ) : (
          <div className={styles.scene} aria-hidden="true">
            <div className={styles.line} data-at={1}>
              <img
                className={styles.train}
                src="/drawings/train.svg"
                width={542}
                height={99}
                alt=""
              />
            </div>
          </div>
        )}
        {others.length > 0 && (
          <nav className={styles.others} aria-labelledby="andere">
            <h2 id="andere">Ook besteld</h2>
            <ul>
              {others.map((one) => {
                const group = productionGroupOf(one.status);
                return (
                  <li key={one.id}>
                    <Link href={`${path}/${edition.id}?bestelling=${one.id}`}>
                      {one.recipient.displayName}, bestelling {one.number}
                    </Link>
                    <span>{group ? productionGroupNames[group] : 'Geannuleerd'}</span>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        {edition.canPrint && (
          <section className={styles.office} aria-labelledby="loket">
            <div className={styles.ticket}>
              <div className={styles.cover}>
                {edition.coverUrl && (
                  <img
                    src={edition.coverUrl}
                    width={280}
                    height={book ? 280 : 396}
                    alt={`De voorkant: ${editionName(edition)}`}
                  />
                )}
                <div>
                  <h2 id="loket">
                    {order ? 'Nog een kaartje?' : `Stap op, ${book ? 'jaarboek' : 'krant'}`}
                  </h2>
                  <p>
                    {order
                      ? `Misschien leest nog iemand ${name} graag op papier.`
                      : `${name.charAt(0).toUpperCase()}${name.slice(1)} is goedgekeurd. Neem een kaartje en ${book ? 'het' : 'ze'} vertrekt op papier.`}
                  </p>
                </div>
              </div>
              <div className={styles.stub}>
                {printsLeft(plan) === 0 ? (
                  <div className={styles.nobody}>
                    <p>{noPrintsLeft(plan)}</p>
                    <ul>
                      <li>
                        <Link href={`/families/${family.id}/abonnement`}>
                          Bekijk jullie abonnement
                        </Link>
                      </li>
                    </ul>
                  </div>
                ) : chosen ? (
                  <TicketForm
                    // A new order starts a new form, with a key of its own.
                    key={orders.length}
                    familyId={family.id}
                    editionId={edition.id}
                    formKey={randomUUID()}
                    chosen={chosen.id}
                    recipients={recipients}
                    left={printsLeft(plan)}
                  />
                ) : (
                  <Nobody familyId={family.id} recipients={recipients} />
                )}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

/** Nobody can get one now: they have one already, or there is no address to send it to. */
function Nobody(props: {
  familyId: string;
  recipients: Awaited<ReturnType<typeof loadPrintOptions>>;
}) {
  const without = props.recipients.filter(({ address }) => !address);
  return (
    <div className={styles.nobody}>
      {without.length > 0 ? (
        <>
          <p>We weten nog niet waar de trein moet stoppen.</p>
          <ul>
            {without.map(({ id, displayName }) => (
              <li key={id}>
                <Link href={`/families/${props.familyId}/adressen/${id}`}>
                  Vul het adres van {displayName} aan
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>Voor iedereen in de straat is er al een afdruk op komst.</p>
      )}
    </div>
  );
}
