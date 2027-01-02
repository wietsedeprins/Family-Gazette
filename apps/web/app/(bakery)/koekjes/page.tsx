import { cookieQuestion } from '@fgos/contracts';
import type { Metadata } from 'next';
import { BakeryPage } from '../bakery';
import styles from '../bakery.module.css';
import { YourAnswer } from './your-answer';

export const metadata: Metadata = { title: 'Koekjes | Family Gazette' };

/** What is counted, in words that say it all. Change this page when `statistics.ts` changes. */
export default function CookiesPage() {
  return (
    <BakeryPage
      title={cookieQuestion.title}
      text={cookieQuestion.text}
      back={{ href: '/', label: 'Naar de voorpagina' }}
      aside={
        <img
          className={styles.tin}
          src="/drawings/cookie-tin.svg"
          width={196}
          height={214}
          alt=""
        />
      }
    >
      <div className={styles.cream}>
        <div className={`${styles.wide} ${styles.story}`}>
          <YourAnswer />
          <section aria-labelledby="wel">
            <h2 id="wel">Dit tellen we na een ja</h2>
            <ul>
              <li>Welk soort pagina je bekijkt, zoals de voorpagina of de waslijn.</li>
              <li>Hoe je ons vond: via een uitnodiging, een zoekmachine of een andere website.</li>
              <li>Hoe snel de eerste pagina er stond, en of er iets stukging.</li>
              <li>Of je een account maakte.</li>
            </ul>
          </section>
          <section aria-labelledby="niet">
            <h2 id="niet">Dit zien we nooit</h2>
            <ul>
              <li>Wat er in je berichten, foto’s en gesprekken staat.</li>
              <li>Bij welke familie je hoort. Het koekje hangt niet aan je account.</li>
              <li>Je adres op internet. Dat schrijven we niet op bij de cijfers.</li>
            </ul>
            <p>
              De cijfers blijven bij ons. Er kijkt geen ander bedrijf mee, en we maken er geen
              reclame mee.
            </p>
          </section>
          <section aria-labelledby="trommel">
            <h2 id="trommel">Wat er in de trommel zit</h2>
            <dl>
              <div>
                <dt>fg_visitor</dt>
                <dd>
                  Een willekeurig nummer om bezoekers te tellen. Alleen na een ja, een half jaar
                  lang. Wat we ermee telden, wissen we na 400 dagen.
                </dd>
              </div>
              <div>
                <dt>fg_cookies</dt>
                <dd>Je antwoord op deze vraag. Na een half jaar vragen we het opnieuw.</dd>
              </div>
              <div>
                <dt>fg_access en fg_refresh</dt>
                <dd>Houden je ingelogd. Zonder die twee gaat je brievenbus niet open.</dd>
              </div>
              <div>
                <dt>fg_invitation en fg_wish</dt>
                <dd>Onthouden een uur lang je uitnodiging of cadeau terwijl je inlogt.</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </BakeryPage>
  );
}
