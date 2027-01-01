import type { Metadata } from 'next';
import { changeOrganization } from '../../../../../lib/organization-actions';
import { loadManagedOrganization } from '../../../../../lib/organization-api';
import { PostForm } from '../../../../(post)/post-form';
import { HousePage, Pane } from '../../../house-page';

export const metadata: Metadata = { title: 'Gegevens van de organisatie | Family Gazette' };

export default async function OrganizationSettingsPage(props: {
  params: Promise<{ organizationId: string }>;
}) {
  const organization = await loadManagedOrganization((await props.params).organizationId);
  const { id, legalName, registrationNumber, billingEmail, updatedAt } = organization;
  return (
    <HousePage
      title="Gegevens van de organisatie"
      back={{ href: `/organisaties/${id}`, label: 'Terug naar het huis' }}
      window={<Pane families={3} />}
    >
      <PostForm
        action={changeOrganization.bind(null, id, updatedAt)}
        submit="Bewaar deze gegevens"
        initial={{
          legalName,
          registrationNumber: registrationNumber ?? '',
          billingEmail: billingEmail ?? '',
        }}
        fields={[
          { name: 'legalName', label: 'Naam, zoals families ze in hun uitnodiging zien' },
          { name: 'registrationNumber', label: 'Ondernemingsnummer', optional: true },
          {
            name: 'billingEmail',
            label: 'E-mailadres voor facturen',
            type: 'email',
            autoComplete: 'off',
            optional: true,
          },
        ]}
      />
    </HousePage>
  );
}
