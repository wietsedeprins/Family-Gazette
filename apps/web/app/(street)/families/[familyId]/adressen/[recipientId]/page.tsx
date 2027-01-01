import { houseIndex } from '@fgos/design';
import type { Metadata } from 'next';
import { changeRecipient, stopDelivery } from '../../../../../../lib/family-actions';
import { loadManagedFamily, loadRecipient } from '../../../../../../lib/family-api';
import { ActionButton } from '../../../../action-button';
import { RecipientForm } from '../../../../recipient-form';
import { StreetPage } from '../../../../street-page';

export const metadata: Metadata = { title: 'Adres aanpassen | Family Gazette' };

export default async function RecipientPage(props: {
  params: Promise<{ familyId: string; recipientId: string }>;
}) {
  const { familyId, recipientId } = await props.params;
  const [family, recipient] = await Promise.all([
    loadManagedFamily(familyId),
    loadRecipient(familyId, recipientId),
  ]);
  const { id, displayName, updatedAt } = recipient;
  return (
    <StreetPage
      title={`Het huis van ${displayName}`}
      back={{ href: `/families/${family.id}`, label: 'Terug naar de straat' }}
      houses={[houseIndex(id)]}
    >
      <RecipientForm
        action={changeRecipient.bind(null, family.id, id, updatedAt)}
        recipient={recipient}
      />
      <ActionButton action={stopDelivery.bind(null, family.id, id)} label="Niet meer bezorgen" />
    </StreetPage>
  );
}
