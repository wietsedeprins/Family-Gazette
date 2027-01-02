import { withdrawLabel } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { legalTexts } from '../../../lib/legal-texts';
import { DoorPage, Draft, Paragraphs } from '../door';
import styles from '../door.module.css';

export const metadata: Metadata = { title: 'Juridisch | Family Gazette' };

export default function LegalPage() {
  return (
    <DoorPage here="/juridisch" ground="door">
      <div className={`${styles.wide} ${styles.rules}`}>
        <h1>De huisregels</h1>
        <img src="/drawings/nail.svg" width={100} height={54} alt="" />
        <div className={styles.sign}>
          <p>Dit zijn onze voorwaarden, in gewone taal.</p>
          <Draft />
          {legalTexts.map(({ id, title, text }, at) => (
            <details key={id} id={id} open={at === 0}>
              <summary>
                <h2>{title}</h2>
              </summary>
              <Paragraphs text={text} />
              {id === 'bedenktijd' && (
                <p>
                  <Link href="/herroepen">{withdrawLabel}</Link> of{' '}
                  <Link href="/herroepen/formulier">print het formulier</Link>
                </p>
              )}
            </details>
          ))}
        </div>
      </div>
    </DoorPage>
  );
}
