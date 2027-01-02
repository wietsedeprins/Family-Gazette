import type { Metadata } from 'next';
import Link from 'next/link';
import { keptFor, privacyReasons, privacyTexts } from '../../../lib/legal-texts';
import { DoorPage, Draft, Facts, Paragraphs } from '../door';
import styles from '../door.module.css';

export const metadata: Metadata = { title: 'Privacy | Family Gazette' };

export default function PrivacyPage() {
  return (
    <DoorPage here="/privacy" ground="night">
      <div className={`${styles.wide} ${styles.window}`}>
        <h1>De gordijnen blijven dicht</h1>
        <p>Wat binnen verteld wordt, is voor de familie. Zo zorgen we daarvoor.</p>
        <img src="/drawings/curtains.svg" width={1132} height={352} alt="" />
      </div>
      <div className={styles.cream}>
        <div className={`${styles.wide} ${styles.promises}`}>
          <Draft />
          <div className={styles.pairs}>
            {privacyTexts.map(({ id, title, text }) => (
              <section key={id} aria-labelledby={id}>
                <h2 id={id}>{title}</h2>
                <Paragraphs text={text} />
              </section>
            ))}
          </div>
          <div className={styles.pairs}>
            <section aria-labelledby="waarom">
              <h2 id="waarom">Wat we hebben, en waarom</h2>
              <Facts facts={privacyReasons.map(({ what, why }) => ({ term: what, value: why }))} />
            </section>
            <section aria-labelledby="bewaren">
              <h2 id="bewaren">Zo lang bewaren we iets</h2>
              <Facts facts={keptFor.map(({ what, period }) => ({ term: what, value: period }))} />
            </section>
          </div>
          <section aria-labelledby="sleutel" className={styles.key}>
            <div>
              <h2 id="sleutel">Jij hebt de sleutel</h2>
              <p>Alles over jou op één plek. Wat in onze koekjestrommel zit, lees je apart.</p>
            </div>
            <div className={styles.keyLinks}>
              <Link href="/gegevens" className={styles.lamp}>
                Naar jouw gegevens
              </Link>
              <Link href="/koekjes">Over de koekjes</Link>
            </div>
          </section>
        </div>
      </div>
    </DoorPage>
  );
}
