import {
  addressLine,
  clockTime,
  copiesText,
  dayAndTime,
  describeAdminEdition,
  describeAdminSubscription,
  familyRoleDescriptions,
  formatMoney,
  fullDay,
  type PaymentView,
  paymentStatusTexts,
  type ProductionOrder,
  productionGroupNames,
  productionGroupOf,
  type SupportFamily,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '../../../../(street)/action-button';
import { returnKey } from '../../../../../lib/admin-actions';
import { loadSupportFamily } from '../../../../../lib/admin-api';
import { KeyPage, OfficePage, Rows } from '../../../keys';
import styles from '../../../keys.module.css';

export const metadata: Metadata = { title: 'Meekijken | Family Gazette' };

const back = { href: '/beheer/meekijken', label: 'Naar de geleende sleutels' };
// The API takes both from columns with a check in the database, and says only "text".
const orderState = (status: string) => {
  const group = productionGroupOf(status as ProductionOrder['status']);
  return group ? productionGroupNames[group] : 'Geannuleerd';
};
const paymentState = (status: string) =>
  (paymentStatusTexts as Record<string, string>)[status] ?? status;

/** Every visit to this page is a line in the log. */
export default async function SupportPage(props: { params: Promise<{ supportId: string }> }) {
  const family = await loadSupportFamily((await props.params).supportId);
  if (!family) {
    return (
      <OfficePage title="Deze sleutel hangt terug" back={back}>
        <p>De tijd is om. Heb je meer tijd nodig? Leen de sleutel dan opnieuw, met een reden.</p>
        <Link href="/beheer/families" className={styles.link}>
          Naar de families
        </Link>
      </OfficePage>
    );
  }
  const { access } = family;
  return (
    <KeyPage
      title={access.familyName}
      text={`Je kijkt mee tot ${clockTime(access.endsAt)} uur. Elke keer dat je kijkt, staat in het logboek.`}
      back={back}
      tag={
        <div className={styles.form}>
          <h2>Waarom je meekijkt</h2>
          <p>{access.reason}</p>
          <ActionButton
            action={returnKey.bind(null, access.id)}
            label="Hang de sleutel terug"
            solid
          />
        </div>
      }
    >
      <div className={styles.papers}>
        <div className={styles.wide}>
          <Papers family={family} />
        </div>
      </div>
    </KeyPage>
  );
}

function Papers({ family }: { family: SupportFamily }) {
  const { subscription } = family;
  const sections = [
    {
      title: 'Leden',
      items: family.members.map(({ id, displayName, email, role, accountRole }) => ({
        id,
        title: displayName,
        facts: [
          email,
          familyRoleDescriptions[role],
          ...(accountRole === 'owner' ? ['eigenaar van het account'] : []),
        ],
      })),
    },
    {
      title: 'Wie de krant krijgt',
      items: family.recipients.map(({ id, displayName, address, status }) => ({
        id,
        title: displayName,
        state: status === 'active' ? undefined : status === 'paused' ? 'Gepauzeerd' : 'Verhuisd',
        facts: [address ? `${address.name}, ${addressLine(address)}` : 'geen adres'],
      })),
    },
    {
      title: 'Kranten',
      items: family.editions.map((edition) => ({
        id: edition.id,
        ...describeAdminEdition(edition),
      })),
    },
    {
      title: 'Bestellingen',
      items: family.printOrders.map((order) => ({
        id: order.id,
        title: `Bestelling ${order.number}, voor ${order.recipientName}`,
        state: orderState(order.status),
        facts: [copiesText(order.copies), dayAndTime(order.createdAt)],
      })),
    },
    {
      title: 'Abonnement',
      items: subscription
        ? [{ id: subscription.id, ...describeAdminSubscription(subscription) }]
        : [],
    },
    {
      title: 'Betalingen',
      items: family.payments.map((payment) => ({
        id: payment.id,
        title: `${formatMoney(payment.amountMinor, payment.currency)}, ${payment.planName}`,
        state: paymentState(payment.status as PaymentView['status']),
        facts: [fullDay(payment.createdAt)],
      })),
    },
  ];
  return sections.map(({ title, items }) => (
    <section key={title} className={styles.found}>
      <h2>{title}</h2>
      {items.length === 0 ? <p>Hier is niets.</p> : <Rows items={items} label={title} />}
    </section>
  ));
}
