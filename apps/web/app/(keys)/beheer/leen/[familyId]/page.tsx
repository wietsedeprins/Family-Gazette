import type { Metadata } from 'next';
import { loadAdminFamily } from '../../../../../lib/admin-api';
import { BorrowForm } from '../../../forms';
import { KeyPage } from '../../../keys';

export const metadata: Metadata = { title: 'Leen een sleutel | Family Gazette' };

export default async function BorrowPage(props: { params: Promise<{ familyId: string }> }) {
  const { familyId } = await props.params;
  const { name } = await loadAdminFamily(familyId);
  return (
    <KeyPage
      title={`Leen de sleutel van ${name}`}
      text="De familie krijgt meteen een mail met je naam en je reden. Daarna sluit de toegang vanzelf."
      back={{ href: '/beheer/families', label: 'Naar de families' }}
      tag={<BorrowForm familyId={familyId} />}
    />
  );
}
