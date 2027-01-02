import { withdrawLabel } from '@fgos/contracts';
import Link from 'next/link';
import styles from './page.module.css';
import { Mailbox, Page, Phone, Proof } from './step-drawings';

const steps = [
  {
    Drawing: Phone,
    title: 'Insturen',
    text: 'Iedereen voegt foto’s en berichtjes toe, in de eigen taal.',
  },
  { Drawing: Page, title: 'Opmaken', text: 'Alles krijgt vanzelf een plek op de pagina.' },
  {
    Drawing: Proof,
    title: 'Nakijken',
    text: 'Jij ziet de proefdruk en keurt goed. Pas dan gaan we drukken.',
  },
  { Drawing: Mailbox, title: 'Bezorgen', text: 'Met de post, digitaal, of allebei.' },
];

export default function LandingPage() {
  return (
    <>
      <header className={styles.header}>
        <span className={styles.logo}>Family Gazette</span>
        <nav aria-label="Hoofdmenu" className={styles.nav}>
          <a href="#werking">Zo werkt het</a>
          <a href="#wie">Voor wie</a>
          <Link href="/abonnementen">Prijzen</Link>
          <Link href="/inloggen">Inloggen</Link>
        </nav>
      </header>
      <main>
        <div className={styles.hero}>
          <div className={styles.intro}>
            <h1>Goed nieuws valt in de bus</h1>
            <p>
              Jullie sturen foto’s en verhalen. Wij bezorgen ze als krant bij oma, opa, of wie je
              maar mist.
            </p>
            <div className={styles.actions}>
              <Link href="/account-maken" className={styles.primary}>
                Begin jullie krant
              </Link>
              <Link href="/cadeau/geven" className={styles.secondary}>
                Geef ze cadeau
              </Link>
            </div>
          </div>
          <img
            className={styles.street}
            src="/street.svg"
            width={1280}
            height={680}
            fetchPriority="high"
            alt="Een Vlaamse straat bij zonsopgang, met een rode brievenbus waar de krant uit steekt"
          />
        </div>
        <section id="werking" className={styles.round}>
          <div className={styles.inner}>
            <h2>De ronde van een verhaal</h2>
            <ol className={styles.steps}>
              {steps.map(({ Drawing, title, text }) => (
                <li key={title}>
                  <Drawing />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section id="wie" className={styles.addresses}>
          <div className={styles.inner}>
            <h2>Op elk adres welkom</h2>
            <ul className={styles.cards}>
              <li className={styles.home}>
                <h3>Bij oma thuis</h3>
                <p>Meerdere grootouders? Elk een eigen krant, in de eigen taal.</p>
              </li>
              <li className={styles.care}>
                <h3>In het woonzorgcentrum</h3>
                <p>Het zorgteam volgt mee op, alleen voor de eigen bewoners.</p>
              </li>
              <li className={styles.shelf}>
                <h3>In de boekenkast</h3>
                <p>Op het einde van het jaar bundelen we alles in een jaarboek.</p>
              </li>
            </ul>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <span className={styles.logo}>Family Gazette</span>
        <span>Jullie verhalen blijven binnen de familie.</span>
        <nav aria-label="Over ons">
          <Link href="/contact">Contact</Link>
          <Link href="/juridisch">Juridisch</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/koekjes">Koekjes</Link>
          <Link href="/herroepen">{withdrawLabel}</Link>
        </nav>
      </footer>
    </>
  );
}
