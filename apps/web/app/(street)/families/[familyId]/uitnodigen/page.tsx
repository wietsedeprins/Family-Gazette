import { familyRoleOptions } from '@fgos/contracts';
import type { Metadata } from 'next';
import { invite } from '../../../../../lib/family-actions';
import { loadManagedFamily } from '../../../../../lib/family-api';
import { PostForm } from '../../../../(post)/post-form';
import { StreetPage } from '../../../street-page';

export const metadata: Metadata = { title: 'Iemand uitnodigen | Family Gazette' };

export default async function InvitePage(props: { params: Promise<{ familyId: string }> }) {
  const { id, name } = await loadManagedFamily((await props.params).familyId);
  return (
    <StreetPage
      title="Wie schrijft er mee?"
      text={`We sturen een e-mail met een uitnodiging voor ${name}. Die blijft 7 dagen geldig.`}
      back={{ href: `/families/${id}`, label: 'Terug naar de straat' }}
      houses={[0, 1, 2]}
    >
      <PostForm
        action={invite.bind(null, id)}
        submit="Verstuur de uitnodiging"
        fields={[{ name: 'email', label: 'E-mailadres', type: 'email', autoComplete: 'off' }]}
        choice={{ name: 'role', legend: 'Wat mag deze persoon doen?', options: familyRoleOptions }}
      />
    </StreetPage>
  );
}
