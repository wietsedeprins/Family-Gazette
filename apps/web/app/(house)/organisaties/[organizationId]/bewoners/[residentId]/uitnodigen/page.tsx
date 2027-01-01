import { linkScopeOptions } from '@fgos/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { inviteFamily } from '../../../../../../../lib/organization-actions';
import { loadManagedResident } from '../../../../../../../lib/organization-api';
import { PostForm } from '../../../../../../(post)/post-form';
import { HousePage, Pane } from '../../../../../house-page';

export const metadata: Metadata = { title: 'Familie uitnodigen | Family Gazette' };

export default async function InviteFamilyPage(props: {
  params: Promise<{ organizationId: string; residentId: string }>;
}) {
  const { organizationId, residentId } = await props.params;
  const resident = await loadManagedResident(organizationId, residentId);
  if (resident.status === 'archived') notFound();
  const { id, displayName } = resident;
  return (
    <HousePage
      title={`Wie schrijft er voor ${displayName}?`}
      text="We sturen een e-mail. De familie beslist zelf, en kan altijd weer stoppen."
      back={{ href: `/organisaties/${organizationId}/bewoners/${id}`, label: 'Terug' }}
      window={<Pane waiting />}
    >
      <PostForm
        action={inviteFamily.bind(null, organizationId, id)}
        submit="Verstuur de uitnodiging"
        fields={[
          { name: 'email', label: 'E-mailadres', type: 'email', autoComplete: 'off' },
          {
            name: 'relationshipLabel',
            label: `Wat zijn zij van ${displayName}? Zoals kinderen of petekind`,
          },
        ]}
        choice={{
          name: 'accessScope',
          legend: 'Wat mag deze familie doen?',
          options: linkScopeOptions,
        }}
      />
    </HousePage>
  );
}
