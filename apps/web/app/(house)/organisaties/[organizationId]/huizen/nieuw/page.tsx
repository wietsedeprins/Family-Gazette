import type { Metadata } from 'next';
import { addSite } from '../../../../../../lib/organization-actions';
import { loadManagedOrganization } from '../../../../../../lib/organization-api';
import { SiteForm } from '../../../../forms';
import { HousePage, Pane } from '../../../../house-page';

export const metadata: Metadata = { title: 'Huis toevoegen | Family Gazette' };

export default async function NewSitePage(props: { params: Promise<{ organizationId: string }> }) {
  const { id, legalName } = await loadManagedOrganization((await props.params).organizationId);
  return (
    <HousePage
      title="Een nieuw huis"
      text={`Elk huis van ${legalName} heeft zijn eigen bewoners en zijn eigen team.`}
      back={{ href: `/organisaties/${id}`, label: 'Terug' }}
      window={<Pane />}
    >
      <SiteForm action={addSite.bind(null, id)} />
    </HousePage>
  );
}
