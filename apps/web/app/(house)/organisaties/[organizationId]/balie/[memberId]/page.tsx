import { describeStaff, siteField } from '@fgos/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadUser } from '../../../../../../lib/family-api';
import { changeStaffSites, removeStaff } from '../../../../../../lib/organization-actions';
import {
  loadManagedOrganization,
  loadSites,
  loadStaff,
} from '../../../../../../lib/organization-api';
import { PostForm } from '../../../../../(post)/post-form';
import { ActionButton } from '../../../../../(street)/action-button';
import { siteFieldsFor } from '../../../../forms';
import { Confirm, HousePage, Pane } from '../../../../house-page';

export const metadata: Metadata = { title: 'Toegang van een collega | Family Gazette' };

export default async function StaffMemberPage(props: {
  params: Promise<{ organizationId: string; memberId: string }>;
}) {
  const { organizationId, memberId } = await props.params;
  const [organization, sites, staff, user] = await Promise.all([
    loadManagedOrganization(organizationId),
    loadSites(organizationId),
    loadStaff(organizationId),
    loadUser(),
  ]);
  const member = staff.find(({ id }) => id === memberId);
  if (!member) notFound();
  const self = member.userId === user.id;
  const everywhere = member.role === 'owner' || member.role === 'admin';
  const removable = member.role !== 'owner' || organization.role === 'owner';
  const access = Object.fromEntries(
    member.sites.map(({ siteId, role }) => [siteField(siteId), role]),
  );
  return (
    <HousePage
      title={self ? `${member.displayName} (jij)` : member.displayName}
      text={`${describeStaff(member)}.`}
      back={{ href: `/organisaties/${organization.id}#balie`, label: 'Terug naar het huis' }}
      window={<Pane families={1} />}
    >
      {everywhere ? (
        <p>Wie de organisatie beheert, kan altijd in elk huis.</p>
      ) : (
        <PostForm
          action={changeStaffSites.bind(null, organization.id, member.id)}
          submit="Bewaar deze toegang"
          initial={access}
          fields={siteFieldsFor(sites)}
        />
      )}
      {removable && (
        <Confirm
          label={self ? 'Verlaat deze organisatie' : `${member.displayName} werkt hier niet meer`}
          text="De toegang stopt meteen. Terugkomen kan met een nieuwe uitnodiging."
        >
          <ActionButton
            action={removeStaff.bind(
              null,
              organization.id,
              member.id,
              self ? '/families' : `/organisaties/${organization.id}#balie`,
            )}
            label="Ja, stop de toegang"
          />
        </Confirm>
      )}
    </HousePage>
  );
}
