import {
  describeBlocker,
  describeDeletion,
  describeExport,
  describeVisit,
  nobodyLooked,
  scheduledText,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Waiting } from '../../(signs)/waiting';
import { ActionButton } from '../../(street)/action-button';
import { askExport, keepAccount } from '../../../lib/privacy-actions';
import { loadOwnData, loadVisits } from '../../../lib/privacy-api';
import { DeletionForm } from '../forms';
import { KeyPage } from '../keys';
import styles from '../keys.module.css';

export const metadata: Metadata = { title: 'Jouw gegevens | Family Gazette' };

export default async function OwnDataPage() {
  const [data, visits] = await Promise.all([loadOwnData(), loadVisits()]);
  const [last, ...older] = visits;
  const copy = describeExport(data.export);
  const leaving = data.deletion?.status === 'scheduled' ? data.deletion : undefined;
  const now = visits.some(({ active }) => active);
  return (
    <KeyPage
      title="Jouw gegevens"
      text={now ? 'Iemand van Family Gazette kijkt nu mee' : 'Je sleutel hangt waar hij hoort'}
      back={{ href: '/families', label: 'Naar je brievenbussen' }}
      tag={
        <section aria-labelledby="wie" className={styles.visits}>
          <h2 id="wie">Wie keek mee?</h2>
          {last ? <Visit visit={last} /> : <p>{nobodyLooked}</p>}
          {older.length > 0 && (
            <details>
              <summary>Eerder</summary>
              {older.map((visit) => (
                <Visit key={visit.id} visit={visit} />
              ))}
            </details>
          )}
        </section>
      }
    >
      {copy.busy && <Waiting />}
      <div className={styles.papers}>
        <div className={`${styles.wide} ${styles.halves}`}>
          <section aria-labelledby="mee">
            <h2 id="mee">Neem alles mee</h2>
            <p role="status">{copy.text}</p>
            <p>
              <Link href="/privacy">Zo gaan we met je gegevens om</Link>
            </p>
            {copy.file && (
              <a href={`/gegevens/bestand/${copy.file}`} className={styles.button} rel="noreferrer">
                Haal mijn gegevens op
              </a>
            )}
            {!copy.busy && (
              <ActionButton
                action={askExport}
                label={copy.file ? 'Maak een nieuw bestand' : 'Vraag mijn gegevens'}
                solid={!copy.file}
              />
            )}
          </section>
          <section aria-labelledby="weg">
            <h2 id="weg">Stoppen</h2>
            {leaving ? (
              <>
                <p role="status">{scheduledText(leaving)}</p>
                <ActionButton
                  action={keepAccount.bind(null, leaving.id)}
                  label="Ik blijf toch"
                  solid
                />
              </>
            ) : (
              <details>
                <summary>Verwijder mijn account</summary>
                {data.blockers.length > 0 ? (
                  <ul>
                    {data.blockers.map((blocker) => (
                      <li key={`${blocker.reason} ${blocker.name}`}>{describeBlocker(blocker)}</li>
                    ))}
                  </ul>
                ) : (
                  <>
                    {describeDeletion(data).map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                    <DeletionForm />
                  </>
                )}
              </details>
            )}
          </section>
        </div>
      </div>
    </KeyPage>
  );
}

function Visit({ visit }: { visit: Awaited<ReturnType<typeof loadVisits>>[number] }) {
  const { who, when, reason } = describeVisit(visit);
  return (
    <div className={styles.visit}>
      <strong>{who}</strong>
      <span>
        {when}, bij {visit.family}
      </span>
      <span>“{reason}”</span>
    </div>
  );
}
