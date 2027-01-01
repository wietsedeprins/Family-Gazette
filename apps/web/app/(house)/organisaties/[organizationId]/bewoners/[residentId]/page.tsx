import {
  consentGiverOptions,
  daysLeft,
  deliveryModeTexts,
  describeConsent,
  describeDay,
  describeEndedLink,
  describeExpiry,
  describeLight,
  describePrint,
  describeRoom,
  familyLinkPageSchema,
  linkInvitationPageSchema,
  localeLabels,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { load } from '../../../../../../lib/family-api';
import {
  bringBackResident,
  endFamilyLink,
  resendFamilyInvitation,
  revokeFamilyInvitation,
} from '../../../../../../lib/organization-actions';
import { loadResident } from '../../../../../../lib/organization-api';
import { PostForm } from '../../../../../(post)/post-form';
import { ActionButton } from '../../../../../(street)/action-button';
import street from '../../../../../(street)/street.module.css';
import { Confirm, HousePage, Notice, Pane } from '../../../../house-page';
import styles from '../../../../house.module.css';

export const metadata: Metadata = { title: 'Een raam in het huis | Family Gazette' };

export default async function ResidentPage(props: {
  params: Promise<{ organizationId: string; residentId: string }>;
  searchParams: Promise<{ post?: string | string[] }>;
}) {
  const { organizationId, residentId } = await props.params;
  const { post } = await props.searchParams;
  const resident = await loadResident(organizationId, residentId);
  const api = `/residents/${resident.id}`;
  const [links, ended, invitations] = await Promise.all([
    load(`${api}/family-links?limit=100`, familyLinkPageSchema),
    load(`${api}/family-links?limit=100&status=revoked`, familyLinkPageSchema),
    load(`${api}/link-invitations?limit=100`, linkInvitationPageSchema),
  ]);
  const { id, displayName, siteName, room, status } = resident;
  const base = `/organisaties/${resident.organizationId}/bewoners/${id}`;
  const gone = status === 'archived';
  const keeps = resident.role === 'site_manager';
  const consent = describeConsent(resident);

  return (
    <HousePage
      title={displayName}
      text={[siteName, describeRoom(room)?.toLowerCase()].filter(Boolean).join(', ')}
      back={{
        href: `/organisaties/${resident.organizationId}?huis=${resident.siteId}`,
        label: 'Terug naar het huis',
      }}
      window={
        <Pane
          families={resident.linkedFamilyCount}
          waiting={resident.openInvitationCount > 0}
          className={styles.wide}
        />
      }
    >
      <Notice post={post} />
      {gone ? (
        <section className={styles.section}>
          <h2>Dit raam is gesloten</h2>
          <p>
            Alle koppelingen met families zijn gestopt. Komt {displayName} terug? Dan is er een
            nieuwe toestemming nodig.
          </p>
          {keeps && (
            <PostForm
              action={bringBackResident.bind(null, resident.organizationId, id, resident.updatedAt)}
              submit="Zet het raam weer open"
              initial={{ consentGivenBy: '' }}
              fields={[
                {
                  name: 'consentGivenBy',
                  label: 'Wie vroeg om de krant?',
                  options: consentGiverOptions(displayName),
                },
              ]}
            />
          )}
        </section>
      ) : (
        <section className={styles.section}>
          <h2>{links.items.length > 0 ? 'Er brandt licht voor' : describeLight(resident)}</h2>
          {status === 'paused' && <p>De krant staat even stil. De koppelingen blijven.</p>}
          {links.items.length > 0 ? (
            <ul className={styles.families}>
              {links.items.map((link) => (
                <li key={link.id}>
                  <h3>{link.familyName}</h3>
                  <p>
                    {link.relationshipLabel}
                    {link.consentedAt && `, sinds ${describeDay(link.consentedAt)}`}
                  </p>
                  <p>{describePrint(link.organizationMayPrint)}</p>
                  {keeps && (
                    <Confirm
                      label="Koppeling stoppen"
                      text={`${link.familyName} kan dan meteen niets meer sturen naar ${displayName}. Opnieuw beginnen kan alleen met een nieuwe uitnodiging.`}
                    >
                      <ActionButton
                        action={endFamilyLink.bind(null, resident.organizationId, id, link.id)}
                        label="Ja, stop deze koppeling"
                        description={`Stop de koppeling met ${link.familyName}`}
                      />
                    </Confirm>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {resident.openInvitationCount === 0 && 'Nodig een familie uit. '}
              Het licht gaat aan zodra de familie zelf ja zegt. Zij beslist ook of jullie haar krant
              mogen afdrukken.
            </p>
          )}
          {keeps && (
            <Link href={`${base}/uitnodigen`} className={street.button}>
              Familie uitnodigen
            </Link>
          )}
        </section>
      )}
      {invitations.items.length > 0 && !gone && (
        <section className={styles.section}>
          <h2>Uitgenodigd</h2>
          <ul className={styles.waiting}>
            {invitations.items.map(({ id: invitationId, email, relationshipLabel, ...rest }) => {
              const declined = rest.status === 'declined';
              return (
                <li key={invitationId}>
                  <p>
                    <strong>{email}</strong>, {relationshipLabel}
                    <br />
                    {declined ? 'Wil liever niet meedoen' : describeExpiry(rest.expiresAt)}
                  </p>
                  {keeps && (
                    <div className={street.links}>
                      {!declined && (
                        <ActionButton
                          action={resendFamilyInvitation.bind(
                            null,
                            resident.organizationId,
                            id,
                            invitationId,
                          )}
                          label={daysLeft(rest.expiresAt) > 0 ? 'Opnieuw sturen' : 'Nieuwe sturen'}
                          description={`Uitnodiging opnieuw sturen naar ${email}`}
                        />
                      )}
                      <ActionButton
                        action={revokeFamilyInvitation.bind(
                          null,
                          resident.organizationId,
                          id,
                          invitationId,
                        )}
                        label={declined ? 'Opruimen' : 'Intrekken'}
                        description={`Uitnodiging van ${email} ${declined ? 'opruimen' : 'intrekken'}`}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!gone && (
        <div className={styles.consent}>
          <p>
            <strong>{consent.who}</strong>
          </p>
          <p>{consent.noted}</p>
          <p>
            De krant komt in het {localeLabels[resident.locale] ?? resident.locale},{' '}
            {deliveryModeTexts[resident.deliveryMode]}.
          </p>
        </div>
      )}
      {ended.items.length > 0 && (
        <details className={styles.confirm}>
          <summary>Vroegere koppelingen ({ended.items.length})</summary>
          {ended.items.map((link) => (
            <p key={link.id}>
              {link.familyName}, {link.relationshipLabel}. {describeEndedLink(link)}.
            </p>
          ))}
        </details>
      )}
      {keeps && !gone && (
        <p className={street.settings}>
          <Link href={`${base}/aanpassen`}>Gegevens van {displayName} aanpassen</Link>
        </p>
      )}
    </HousePage>
  );
}
