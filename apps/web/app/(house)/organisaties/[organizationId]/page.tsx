import {
  daysLeft,
  describeExpiry,
  describeLight,
  describeRoom,
  describeSiteRole,
  describeStaff,
  residentPageSchema,
  staffInvitationPageSchema,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  changeSiteStatus,
  resendStaffInvitation,
  revokeStaffInvitation,
} from '../../../../lib/organization-actions';
import { load, loadUser } from '../../../../lib/family-api';
import {
  loadOrganization,
  loadSites,
  loadStaff,
  manages as managesAll,
} from '../../../../lib/organization-api';
import { ActionButton } from '../../../(street)/action-button';
import { initials, StreetHeader } from '../../../(street)/street-page';
import street from '../../../(street)/street.module.css';
import { Notice, Pane } from '../../house-page';
import styles from '../../house.module.css';

export const metadata: Metadata = { title: 'Het grote huis | Family Gazette' };

type Search = Record<'huis' | 'na' | 'post', string | string[] | undefined>;
const one = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

export default async function OrganizationPage(props: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Search>;
}) {
  const { organizationId } = await props.params;
  const { huis, na, post } = await props.searchParams;
  const [organization, sites] = await Promise.all([
    loadOrganization(organizationId),
    loadSites(organizationId),
  ]);
  const manages = managesAll(organization);
  const base = `/organisaties/${organization.id}`;
  const api = `/organizations/${organization.id}`;
  const site = sites.find(({ id }) => id === one(huis)) ?? sites[0];
  const keeps = site?.role === 'site_manager';
  const none = { items: [], nextCursor: null };
  const residentsOf = (siteId: string, query: string) =>
    load(`${api}/residents?siteId=${siteId}&limit=100${query}`, residentPageSchema);
  const after = one(na) ? `&cursor=${encodeURIComponent(one(na) ?? '')}` : '';
  const [residents, former, closed, staff, invitations, user] = await Promise.all([
    site ? residentsOf(site.id, after) : none,
    site && keeps ? residentsOf(site.id, '&status=archived') : none,
    manages ? loadSites(organization.id, 'archived') : [],
    manages ? loadStaff(organization.id) : [],
    manages ? load(`${api}/staff-invitations?limit=100`, staffInvitationPageSchema) : none,
    loadUser(),
  ]);

  return (
    <div className={street.page}>
      <main className={styles.sky}>
        <StreetHeader back={{ href: '/families', label: 'Mijn brievenbussen' }} />
        <div className={styles.inner}>
          <h1>{site ? `Wie woont er in ${site.name}?` : organization.legalName}</h1>
          {!site && (
            <p className={styles.lead}>
              {manages
                ? 'Hier staat nog geen huis. Zet het eerste neer, en geef daarna de bewoners een raam.'
                : 'Je hebt nog geen toegang tot een huis. Vraag een beheerder om je er een te geven.'}
            </p>
          )}
          {(sites.length > 1 || manages) && (
            <nav aria-label="Huizen">
              <ul className={styles.sites}>
                {sites.map(({ id, name, address }) => (
                  <li key={id}>
                    <Link href={`${base}?huis=${id}`} aria-current={id === site?.id || undefined}>
                      {name}, {address.city}
                    </Link>
                  </li>
                ))}
                {manages && (
                  <li>
                    <Link href={`${base}/huizen/nieuw`} className={styles.add}>
                      Huis toevoegen
                    </Link>
                  </li>
                )}
              </ul>
            </nav>
          )}
          <img className={styles.roof} src="/drawings/roof.svg" width={1160} height={130} alt="" />
          <div className={styles.walls}>
            {residents.items.length > 0 ? (
              <ul className={styles.rooms} aria-label="Bewoners">
                {residents.items.map((resident) => (
                  <li key={resident.id}>
                    <Link href={`${base}/bewoners/${resident.id}`} className={styles.room}>
                      <Pane
                        families={resident.linkedFamilyCount}
                        waiting={resident.openInvitationCount > 0}
                      />
                      <strong>{resident.displayName}</strong>
                      {resident.room && <span>{describeRoom(resident.room)}</span>}
                      <span>{describeLight(resident)}</span>
                      {resident.status === 'paused' && <span>De krant staat even stil</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>
                {site
                  ? 'Nog niemand heeft hier een raam. Wie mag als eerste een krant krijgen?'
                  : 'Zodra er een huis is, zie je hier voor wie er licht brandt.'}
              </p>
            )}
            <div className={styles.doors}>
              {site && keeps && (
                <Link href={`${base}/bewoners/nieuw?huis=${site.id}`} className={styles.lamp}>
                  Bewoner toevoegen
                </Link>
              )}
              {site && after && <Link href={`${base}?huis=${site.id}`}>Terug naar de eerste</Link>}
              {site && residents.nextCursor && (
                <Link href={`${base}?huis=${site.id}&na=${residents.nextCursor}`}>
                  Volgende bewoners
                </Link>
              )}
              {site && manages && (
                <Link href={`${base}/huizen/${site.id}`}>{site.name} aanpassen</Link>
              )}
            </div>
            {former.items.length > 0 && (
              <details className={styles.moved}>
                <summary>Wonen hier niet meer ({former.items.length})</summary>
                <ul>
                  {former.items.map(({ id, displayName }) => (
                    <li key={id}>
                      <Link href={`${base}/bewoners/${id}`}>{displayName}</Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
      </main>
      <section
        id="balie"
        className={`${street.newsroom} ${styles.desk}`}
        aria-labelledby="balie-titel"
      >
        <div className={street.inner}>
          <div className={street.newsroomTop}>
            <h2 id="balie-titel">Aan de balie</h2>
            {manages && (
              <Link href={`${base}/balie/uitnodigen`} className={street.button}>
                Collega uitnodigen
              </Link>
            )}
          </div>
          <Notice post={post} />
          <ul className={street.members}>
            {manages ? (
              staff.map((member) => {
                const self = member.userId === user.id;
                return (
                  <li key={member.id}>
                    <span className={street.portrait} aria-hidden="true">
                      {initials(member.displayName)}
                    </span>
                    <div>
                      <h3>{self ? `${member.displayName} (jij)` : member.displayName}</h3>
                      <p>{describeStaff(member)}</p>
                      <Link
                        href={`${base}/balie/${member.id}`}
                        aria-label={`Toegang wijzigen: ${member.displayName}`}
                      >
                        Toegang wijzigen
                      </Link>
                    </div>
                  </li>
                );
              })
            ) : (
              <li>
                <span className={street.portrait} aria-hidden="true">
                  {initials(user.displayName)}
                </span>
                <div>
                  <h3>{user.displayName} (jij)</h3>
                  <p>
                    {sites.map(({ role, name }) => describeSiteRole(role, name)).join(', ') ||
                      'Heeft nog geen huis'}
                  </p>
                </div>
              </li>
            )}
          </ul>
          {invitations.items.length > 0 && (
            <ul className={street.invitations} aria-label="Uitgenodigde collega’s">
              {invitations.items.map((invitation) => (
                <li key={invitation.id}>
                  <p>
                    <strong>{invitation.email}</strong> <span>{describeStaff(invitation)}.</span>{' '}
                    <span>{describeExpiry(invitation.expiresAt)}</span>
                  </p>
                  <div className={street.links}>
                    <ActionButton
                      action={resendStaffInvitation.bind(null, organization.id, invitation.id)}
                      label={
                        daysLeft(invitation.expiresAt) > 0 ? 'Opnieuw sturen' : 'Nieuwe sturen'
                      }
                      description={`Uitnodiging opnieuw sturen naar ${invitation.email}`}
                    />
                    <ActionButton
                      action={revokeStaffInvitation.bind(null, organization.id, invitation.id)}
                      label="Intrekken"
                      description={`Uitnodiging intrekken van ${invitation.email}`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {closed.length > 0 && (
            <ul className={street.invitations} aria-label="Gesloten huizen">
              {closed.map(({ id, name, updatedAt }) => (
                <li key={id}>
                  <p>{name} is gesloten.</p>
                  <ActionButton
                    action={changeSiteStatus.bind(null, organization.id, id, updatedAt, 'active')}
                    label="Weer openen"
                    description={`${name} weer openen`}
                  />
                </li>
              ))}
            </ul>
          )}
          {manages && (
            <p className={street.settings}>
              <Link href={`${base}/instellingen`}>Gegevens van {organization.legalName}</Link>
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
