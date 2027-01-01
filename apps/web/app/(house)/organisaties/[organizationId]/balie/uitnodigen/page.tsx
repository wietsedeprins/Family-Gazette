import { staffRoleOptions } from '@fgos/contracts';
import type { Metadata } from 'next';
import { inviteStaff } from '../../../../../../lib/organization-actions';
import { loadManagedOrganization, loadSites } from '../../../../../../lib/organization-api';
import { PostForm } from '../../../../../(post)/post-form';
import { siteFieldsFor } from '../../../../forms';
import { HousePage, Pane } from '../../../../house-page';

export const metadata: Metadata = { title: 'Collega uitnodigen | Family Gazette' };

export default async function InviteStaffPage(props: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await props.params;
  const [{ id, legalName }, sites] = await Promise.all([
    loadManagedOrganization(organizationId),
    loadSites(organizationId),
  ]);
  return (
    <HousePage
      title="Wie helpt er aan de balie?"
      text={`We sturen een e-mail met een uitnodiging voor ${legalName}. Die blijft 7 dagen geldig.`}
      back={{ href: `/organisaties/${id}#balie`, label: 'Terug naar het huis' }}
      window={<Pane waiting />}
    >
      <PostForm
        action={inviteStaff.bind(null, id)}
        submit="Verstuur de uitnodiging"
        fields={[
          { name: 'email', label: 'E-mailadres', type: 'email', autoComplete: 'off' },
          ...siteFieldsFor(sites),
        ]}
        // Without a site there is nothing to choose below.
        choice={{
          name: 'role',
          legend: 'Wat doet deze collega?',
          options: sites.length > 0 ? staffRoleOptions : staffRoleOptions.slice(1),
        }}
      />
    </HousePage>
  );
}
