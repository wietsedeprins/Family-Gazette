import type { Metadata } from 'next';
import Link from 'next/link';
import { loadMessages } from '../../../../../../lib/content-api';
import { loadFamily } from '../../../../../../lib/family-api';
import { LinePage, Lines } from '../../../../line';
import styles from '../../../../line.module.css';

export const metadata: Metadata = { title: 'Van de lijn gehaald | Family Gazette' };

export default async function ArchivePage(props: {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<{ na?: string | string[] }>;
}) {
  const [{ familyId }, { na }] = await Promise.all([props.params, props.searchParams]);
  const family = await loadFamily(familyId);
  const messages = await loadMessages(family.id, {
    status: 'archived',
    limit: 9,
    cursor: typeof na === 'string' ? na : undefined,
  });
  const base = `/families/${family.id}/berichten`;
  return (
    <LinePage
      title="Van de lijn gehaald"
      text="Deze berichten zijn bewaard, maar komen niet meer in een nieuwe krant."
      back={{ href: base, label: 'Terug naar de waslijn' }}
      below={
        messages.nextCursor && (
          <Link href={`${base}/archief?na=${messages.nextCursor}`}>Oudere berichten</Link>
        )
      }
    >
      <Lines messages={messages.items} base={base} />
      {messages.items.length === 0 && (
        <div className={styles.line} data-solo>
          <p className={styles.empty}>Hier ligt niets.</p>
        </div>
      )}
    </LinePage>
  );
}
