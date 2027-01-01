import { messageTitle } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadMessages } from '../../../../../lib/content-api';
import { loadFamily } from '../../../../../lib/family-api';
import street from '../../../../(street)/street.module.css';
import { LinePage, Lines } from '../../../line';
import styles from '../../../line.module.css';

export const metadata: Metadata = { title: 'De waslijn | Family Gazette' };

export default async function LineOfFamily(props: {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<{ na?: string | string[] }>;
}) {
  const [{ familyId }, { na }] = await Promise.all([props.params, props.searchParams]);
  const cursor = typeof na === 'string' ? na : undefined;
  const family = await loadFamily(familyId);
  const writes = family.role !== 'reader' && family.status !== 'archived';
  const [messages, drafts] = await Promise.all([
    loadMessages(family.id, { status: 'submitted', limit: 9, cursor }),
    writes && !cursor ? loadMessages(family.id, { status: 'draft', limit: 20 }) : undefined,
  ]);
  const base = `/families/${family.id}/berichten`;

  return (
    <LinePage
      title={cursor ? 'Wat er eerder hing' : 'Wat hangt er aan de lijn?'}
      back={{ href: `/families/${family.id}`, label: `Naar de straat van ${family.name}` }}
      action={
        writes && (
          <Link href={`${base}/nieuw`} className={street.button}>
            Bericht ophangen
          </Link>
        )
      }
      below={
        <>
          {cursor && <Link href={base}>Terug naar de nieuwste</Link>}
          {messages.nextCursor && (
            <Link href={`${base}?na=${messages.nextCursor}`}>Oudere berichten</Link>
          )}
          <Link href={`/families/${family.id}/vertalen/fr-BE`}>Vertalingen</Link>
          <Link href={`${base}/archief`}>Van de lijn gehaald</Link>
        </>
      }
    >
      <Lines messages={messages.items} base={base} />
      {messages.items.length === 0 && (
        <div className={styles.line} data-solo>
          <p className={styles.empty}>
            {writes
              ? 'De lijn is nog leeg. Hang er als eerste iets aan, een foto is al genoeg.'
              : 'De lijn is nog leeg. Zodra iemand iets ophangt, zie je het hier.'}
          </p>
        </div>
      )}
      {drafts && drafts.items.length > 0 && (
        <section id="wasmand" className={styles.basket} aria-labelledby="wasmand-titel">
          <img src="/drawings/basket.svg" width={170} height={120} alt="" />
          <div>
            <h2 id="wasmand-titel">Nog in jouw wasmand</h2>
            <p>Alleen jij ziet {drafts.items.length === 1 ? 'dit klad' : 'deze kladjes'}.</p>
            <ul>
              {drafts.items.map((draft) => (
                <li key={draft.id}>
                  <span>“{messageTitle(draft)}”</span>
                  <Link
                    href={`${base}/${draft.id}/aanpassen`}
                    aria-label={`Verder schrijven: ${messageTitle(draft)}`}
                  >
                    Verder schrijven
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </LinePage>
  );
}
