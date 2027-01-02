import { companySchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import { callApi } from '../../../../lib/api';
import { PrintButton } from '../../../(garden)/forms';
import { StreetHeader } from '../../../(street)/street-page';
import { Missing } from '../../../(door)/door';
import { Calendar } from '../../calendar';
import styles from './sheet.module.css';

export const metadata: Metadata = { title: 'Herroepen op papier | Family Gazette' };

const lines = ['Aankoop en nummer van het betaalbewijs', 'Besteld op', 'Naam', 'Adres'];

/** The form of the law on one sheet of A4, for who would rather send a letter. */
export default async function PaperForm() {
  const company = await callApi('/company', { schema: companySchema });
  const { name = null, address = null, email = null } = company.ok ? company.data : {};
  const known = [name, address, email].filter((part) => part !== null);
  return (
    <main className={styles.page}>
      <div className={styles.bar}>
        <StreetHeader back={{ href: '/herroepen', label: 'Terug naar de kalender' }} />
        <div>
          <PrintButton>Print het formulier</PrintButton>
          <p>Kies A4, zonder marges en met achtergrondkleuren.</p>
        </div>
      </div>
      <article className={styles.sheet}>
        <div className={styles.top}>
          <h1>Liever op papier?</h1>
          <div>
            <Calendar head="bedenktijd" number="14" foot="dagen" />
          </div>
        </div>
        <div className={styles.letter}>
          <p>
            <strong>
              Vul dit in en stuur het op binnen 14 dagen na je aankoop. Online gaat het sneller.
            </strong>
          </p>
          <p>
            Aan {known.join(', ')}
            {(!address || !email) && (
              <>
                <span className={styles.gap}>
                  <Missing>naam, adres en e-mail van de zaak</Missing>
                </span>
                <span className={styles.rule} />
              </>
            )}
          </p>
          <p>Ik deel u hierbij mee dat ik onze overeenkomst over de volgende aankoop herroep:</p>
          {lines.map((line) => (
            <p key={line} className={styles.line}>
              {line}
            </p>
          ))}
          <div className={styles.signing}>
            <p className={styles.line}>Handtekening</p>
            <p className={styles.line}>Datum</p>
          </div>
        </div>
        <footer>
          <span>Family Gazette</span>
          <span>Formulier voor herroeping</span>
        </footer>
      </article>
    </main>
  );
}
