import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { addResident } from '../../../../../../lib/organization-actions';
import { loadManagedSites, loadOrganization } from '../../../../../../lib/organization-api';
import { ResidentForm } from '../../../../forms';
import { HousePage, Pane } from '../../../../house-page';

export const metadata: Metadata = { title: 'Bewoner toevoegen | Family Gazette' };

export default async function NewResidentPage(props: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ huis?: string | string[] }>;
}) {
  const { organizationId } = await props.params;
  const { huis } = await props.searchParams;
  const [organization, sites] = await Promise.all([
    loadOrganization(organizationId),
    loadManagedSites(organizationId),
  ]);
  if (sites.length === 0) notFound();
  const site = sites.find(({ id }) => id === huis);
  return (
    <HousePage
      title="Wie krijgt er een raam?"
      text="Vraag het eerst aan de bewoner zelf. We bewaren alleen wat de krant nodig heeft."
      back={{
        href: `/organisaties/${organization.id}${site ? `?huis=${site.id}` : ''}`,
        label: 'Terug naar het huis',
      }}
      window={<Pane />}
    >
      <ResidentForm
        action={addResident.bind(null, organization.id)}
        sites={sites}
        siteId={site?.id}
      />
    </HousePage>
  );
}
