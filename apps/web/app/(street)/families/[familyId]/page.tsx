import {
  daysLeft,
  deliveryModeTexts,
  describeExpiry,
  describeUnread,
  familyInvitationPageSchema,
  familyRoleDescriptions,
  linkedResidentPageSchema,
  localeLabels,
  ownFamilyRoleDescriptions,
  recipientPageSchema,
} from '@fgos/contracts';
import { houseIndex } from '@fgos/design';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  changeFamilyStatus,
  resendInvitation,
  resumeDelivery,
  revokeInvitation,
} from '../../../../lib/family-actions';
import { loadRoom } from '../../../../lib/chat-api';
import { load, loadFamily, loadMembers, loadUser } from '../../../../lib/family-api';
import { ActionButton } from '../../action-button';
import { Flat, House, initials, StreetHeader } from '../../street-page';
import styles from '../../street.module.css';

export const metadata: Metadata = { title: 'De straat van je familie | Family Gazette' };

const notices: Record<string, string> = {
  verstuurd: 'De uitnodiging is onderweg.',
  mislukt: 'De uitnodiging staat klaar, maar de e-mail vertrok niet. Stuur ze straks opnieuw.',
  ingetrokken: 'De uitnodiging is ingetrokken. De link in de e-mail werkt niet meer.',
};

export default async function FamilyPage(props: {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<{ post?: string | string[] }>;
}) {
  const { familyId } = await props.params;
  const { post } = await props.searchParams;
  const family = await loadFamily(familyId);
  const manages = family.role === 'family_admin';
  const seesAddresses = manages || family.role === 'editor';
  const base = `/families/${family.id}`;
  const none = { items: [], nextCursor: null };
  const [user, members, room, recipients, linked, archived, invitations] = await Promise.all([
    loadUser(),
    loadMembers(family.id),
    loadRoom(family.id),
    seesAddresses ? load(`${base}/recipients?limit=100`, recipientPageSchema) : none,
    seesAddresses ? load(`${base}/residents?limit=100`, linkedResidentPageSchema) : none,
    manages ? load(`${base}/recipients?limit=100&status=archived`, recipientPageSchema) : none,
    manages ? load(`${base}/invitations?limit=100`, familyInvitationPageSchema) : none,
  ]);
  const closed = family.status === 'archived';
  const notice = typeof post === 'string' ? notices[post] : undefined;

  return (
    <div className={styles.page}>
      <div className={styles.sky}>
        <StreetHeader back={{ href: '/families', label: 'Mijn brievenbussen' }} />
        <main id="straat" className={styles.street}>
          <h1>De straat van {family.name}</h1>
          <p>
            {seesAddresses
              ? recipients.items.length + linked.items.length > 0
                ? 'Bij elk huis valt jullie krant in de bus.'
                : 'Hier staat nog geen huis. Wie mag de eerste krant krijgen?'
              : `${ownFamilyRoleDescriptions[family.role]}. Aan de waslijn hangen jullie berichten en foto’s.`}
          </p>
          <p className={styles.toLine}>
            <Link href={`${base}/berichten`} className={styles.button}>
              Kijk wat er aan de waslijn hangt
            </Link>
            <Link href={`${base}/kiosk`} className={styles.across}>
              Naar de kiosk
            </Link>
            <Link href={`${base}/verjaardagen`} className={styles.across}>
              Wie is er jarig?
            </Link>
            <Link href={`${base}/over-de-straat`} className={styles.across}>
              Praat over de straat
              {room.unreadCount > 0 && <span>{describeUnread(room.unreadCount)}</span>}
            </Link>
          </p>
          {family.status !== 'active' && (
            <div className={styles.closed}>
              <p>
                {closed
                  ? 'Deze familie is opgeheven. Alles is bewaard, maar er kan niets meer bij.'
                  : 'De krant staat even stil. Jullie straat blijft zoals ze is.'}
              </p>
              {manages && (
                <ActionButton
                  action={changeFamilyStatus.bind(null, family.id, family.updatedAt, 'active')}
                  label={closed ? 'Open de straat weer' : 'Start de krant weer'}
                />
              )}
            </div>
          )}
          {seesAddresses ? (
            <ul className={styles.houses} aria-label="Wie de krant krijgt">
              {recipients.items.map((recipient) => (
                <li key={recipient.id}>
                  <House index={houseIndex(recipient.id)} />
                  <div className={styles.plate}>
                    <h2>{recipient.displayName}</h2>
                    {recipient.address && (
                      <p>
                        {recipient.address.line1} {recipient.address.line2}
                        <br />
                        {recipient.address.postalCode} {recipient.address.city}
                      </p>
                    )}
                    <p className={styles.small}>
                      {localeLabels[recipient.locale] ?? recipient.locale},{' '}
                      {deliveryModeTexts[recipient.deliveryMode]}
                      {recipient.status === 'paused' && ', staat even stil'}
                    </p>
                    {!closed && (
                      <Link
                        href={`${base}/krant/${recipient.id}`}
                        aria-label={`Krant klaarmaken: ${recipient.displayName}`}
                      >
                        Krant klaarmaken
                      </Link>
                    )}
                    <Link
                      href={`${base}/kiosk?voor=${recipient.id}`}
                      aria-label={`Gazetten van ${recipient.displayName}`}
                    >
                      Gazetten
                    </Link>
                    {manages && !closed && (
                      <Link
                        href={`${base}/adressen/${recipient.id}`}
                        aria-label={`Aanpassen: ${recipient.displayName}`}
                      >
                        Aanpassen
                      </Link>
                    )}
                  </div>
                </li>
              ))}
              {linked.items.map(({ id, displayName, siteName, organizationName }) => (
                <li key={id}>
                  <Flat />
                  <div className={styles.plate}>
                    <h2>{displayName}</h2>
                    <p>
                      Woont in {siteName}
                      <br />
                      {organizationName}
                    </p>
                    {!closed && (
                      <Link
                        href={`${base}/krant/${id}`}
                        aria-label={`Krant klaarmaken: ${displayName}`}
                      >
                        Krant klaarmaken
                      </Link>
                    )}
                    <Link
                      href={`${base}/kiosk?voor=${id}`}
                      aria-label={`Gazetten van ${displayName}`}
                    >
                      Gazetten
                    </Link>
                    <Link
                      href={`${base}/bewoners/${id}`}
                      aria-label={`Bekijk het raam van ${displayName}`}
                    >
                      Bekijk het raam
                    </Link>
                  </div>
                </li>
              ))}
              {manages && !closed && (
                <li>
                  <House />
                  <Link href={`${base}/adressen/nieuw`} className={styles.newPlate}>
                    <strong>Nieuw adres</strong>
                    <span>Wie krijgt de krant nog?</span>
                  </Link>
                </li>
              )}
            </ul>
          ) : (
            <div className={styles.neighbours}>
              {[0, 1, 2].map((house) => (
                <House key={house} index={house} />
              ))}
            </div>
          )}
          {recipients.nextCursor && <p>Dit zijn de eerste 100 huizen van jullie straat.</p>}
          {archived.items.length > 0 && !closed && (
            <details className={styles.moved}>
              <summary>Krijgen de krant niet meer ({archived.items.length})</summary>
              <ul>
                {archived.items.map(({ id, displayName, updatedAt }) => (
                  <li key={id}>
                    <span>{displayName}</span>
                    <ActionButton
                      action={resumeDelivery.bind(null, family.id, id, updatedAt)}
                      label="Opnieuw bezorgen"
                      description={`Opnieuw bezorgen bij ${displayName}`}
                    />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </main>
      </div>
      <section id="redactie" className={styles.newsroom} aria-labelledby="redactie-titel">
        <div className={styles.inner}>
          <div className={styles.newsroomTop}>
            <h2 id="redactie-titel">Op de redactie</h2>
            {manages && !closed && (
              <Link href={`${base}/uitnodigen`} className={styles.button}>
                Iemand uitnodigen
              </Link>
            )}
          </div>
          {notice && (
            <p role="status" className={styles.notice}>
              {notice}
            </p>
          )}
          <ul className={styles.members}>
            {members.map(({ id, userId, displayName, role }) => {
              const self = userId === user.id;
              return (
                <li key={id}>
                  <span className={styles.portrait} aria-hidden="true">
                    {initials(displayName)}
                  </span>
                  <div>
                    <h3>{self ? `${displayName} (jij)` : displayName}</h3>
                    <p>{familyRoleDescriptions[role]}</p>
                    {!closed && (manages || self) && (
                      <Link
                        href={`${base}/leden/${id}`}
                        aria-label={`${manages ? 'Rol wijzigen' : 'Familie verlaten'}: ${displayName}`}
                      >
                        {manages ? 'Rol wijzigen' : 'Familie verlaten'}
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {invitations.items.length > 0 && (
            <ul className={styles.invitations} aria-label="Uitnodigingen">
              {invitations.items.map(({ id, email, expiresAt }) => (
                <li key={id}>
                  <p>
                    <strong>{email}</strong> <span>{describeExpiry(expiresAt)}</span>
                  </p>
                  <div className={styles.links}>
                    {!closed && (
                      <ActionButton
                        action={resendInvitation.bind(null, family.id, id)}
                        label={daysLeft(expiresAt) > 0 ? 'Opnieuw sturen' : 'Nieuwe sturen'}
                        description={`Uitnodiging opnieuw sturen naar ${email}`}
                      />
                    )}
                    <ActionButton
                      action={revokeInvitation.bind(null, family.id, id)}
                      label="Intrekken"
                      description={`Uitnodiging intrekken van ${email}`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className={styles.settings}>
            <Link href={`${base}/abonnement`}>Jullie abonnement</Link>
            {manages && !closed && (
              <Link href={`${base}/instellingen`}>Instellingen van de familie</Link>
            )}
          </p>
        </div>
      </section>
    </div>
  );
}
