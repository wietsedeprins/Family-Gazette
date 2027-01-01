import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { saveMessage } from '../../../../../../lib/content-actions';
import { loadLimits } from '../../../../../../lib/content-api';
import { loadFamily } from '../../../../../../lib/family-api';
import { Composer } from '../../../../composer';
import { LinePage } from '../../../../line';

export const metadata: Metadata = { title: 'Bericht ophangen | Family Gazette' };

export default async function NewMessagePage(props: { params: Promise<{ familyId: string }> }) {
  const { familyId } = await props.params;
  const [family, limits] = await Promise.all([loadFamily(familyId), loadLimits(familyId)]);
  if (family.role === 'reader' || family.status === 'archived') notFound();
  return (
    <LinePage
      title="Wat hang je op?"
      back={{ href: `/families/${family.id}/berichten`, label: 'Terug naar de waslijn' }}
    >
      <Composer
        action={saveMessage.bind(null, family.id, undefined)}
        familyId={family.id}
        limits={limits}
      />
    </LinePage>
  );
}
