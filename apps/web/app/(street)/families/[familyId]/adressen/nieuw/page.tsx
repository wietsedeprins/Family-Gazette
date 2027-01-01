import type { Metadata } from 'next';
import { addRecipient } from '../../../../../../lib/family-actions';
import { loadManagedFamily } from '../../../../../../lib/family-api';
import { RecipientForm } from '../../../../recipient-form';
import { StreetPage } from '../../../../street-page';

export const metadata: Metadata = { title: 'Nieuw adres | Family Gazette' };

export default async function NewRecipientPage(props: { params: Promise<{ familyId: string }> }) {
  const { id, name } = await loadManagedFamily((await props.params).familyId);
  return (
    <StreetPage
      title="Wie krijgt de krant nog?"
      text={`Er komt een huis bij in de straat van ${name}.`}
      back={{ href: `/families/${id}`, label: 'Terug naar de straat' }}
      houses={[undefined]}
    >
      <RecipientForm action={addRecipient.bind(null, id)} />
    </StreetPage>
  );
}
