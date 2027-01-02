import {
  birthdayPageSchema,
  birthdaysText,
  closingMailText,
  closingMailUnconfirmed,
  closingSchema,
  dayOf,
  describeBirthday,
  describeClosing,
  mayKeepBirthdays,
  noBirthdays,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { addBirthday, setClosingMail } from '../../../../../lib/birthday-actions';
import { load, loadFamily, loadUser } from '../../../../../lib/family-api';
import { ActionButton } from '../../../../(street)/action-button';
import { BakeryPage, Cake } from '../../../bakery';
import styles from '../../../bakery.module.css';
import { BirthdayForm } from '../../../birthday-form';

export const metadata: Metadata = { title: 'Wie is er jarig? | Family Gazette' };

export default async function BirthdaysPage(props: {
  params: Promise<{ familyId: string }>;
  searchParams: Promise<{ vanaf?: string; taart?: string | string[] }>;
}) {
  const [{ familyId }, { vanaf, taart }] = await Promise.all([props.params, props.searchParams]);
  const family = await loadFamily(familyId);
  const base = `/families/${family.id}`;
  const from = vanaf ? `&cursor=${encodeURIComponent(vanaf)}` : '';
  const [birthdays, closing, user] = await Promise.all([
    load(`${base}/birthdays?limit=50${from}`, birthdayPageSchema),
    load(`${base}/closing`, closingSchema),
    loadUser(),
  ]);
  const open = family.status !== 'archived';
  const writes = open && mayKeepBirthdays(family.role);
  const card = open ? describeClosing(closing, family.name) : undefined;
  const today = dayOf(new Date());
  return (
    <BakeryPage
      title="Wie is er jarig?"
      text={birthdaysText}
      back={{ href: base, label: 'Terug naar de straat' }}
    >
      <div className={`${styles.wide} ${styles.party}`}>
        {card && (
          <section className={styles.closing} aria-labelledby="sluit">
            <h2 id="sluit">{card.title}</h2>
            <p>{card.text}</p>
            {writes && (
              <Link href={`${base}/berichten/nieuw`} className={styles.button}>
                Schrijf iets
              </Link>
            )}
            {writes && (
              <div id="mail" className={styles.mail}>
                <p>
                  {closing.mailMe
                    ? 'De herinnering per mail staat aan.'
                    : 'De herinnering per mail staat uit.'}{' '}
                  {closing.mailMe && !user.emailConfirmed ? closingMailUnconfirmed : ''}
                </p>
                <ActionButton
                  action={setClosingMail.bind(null, family.id, !closing.mailMe)}
                  label={closing.mailMe ? 'Zet uit' : 'Zet aan'}
                  description={`${closing.mailMe ? 'Zet uit' : 'Zet aan'}: ${closingMailText}`}
                />
              </div>
            )}
          </section>
        )}
        {typeof taart === 'string' && (
          <p role="status" className={styles.notice}>
            De taart van {taart} staat klaar.
          </p>
        )}
        {birthdays.items.length === 0 ? (
          <p className={styles.nothing}>{noBirthdays}</p>
        ) : (
          <ul className={styles.cakes} aria-label="Verjaardagen">
            {birthdays.items.map((birthday, index) => {
              const { title, when, age } = describeBirthday(birthday, today);
              return (
                <li key={birthday.id}>
                  <Cake age={age} index={index} />
                  <div>
                    <h2>{title}</h2>
                    <p>{when}</p>
                    {writes && (
                      <Link
                        href={`${base}/verjaardagen/${birthday.id}`}
                        aria-label={`Pas aan: ${birthday.name}`}
                      >
                        Pas aan
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {birthdays.nextCursor && (
          <p>
            <Link
              href={`${base}/verjaardagen?vanaf=${encodeURIComponent(birthdays.nextCursor)}`}
              className={styles.link}
            >
              Later in het jaar
            </Link>
          </p>
        )}
      </div>
      {writes && (
        <section className={styles.bench} aria-labelledby="erbij">
          <div className={styles.wide}>
            <div className={styles.order}>
              <h2 id="erbij">Zet een verjaardag erbij</h2>
              <BirthdayForm
                // Starts empty again after one was added.
                key={birthdays.items.length}
                action={addBirthday.bind(null, family.id)}
                submit="Bestel een taart"
              />
            </div>
          </div>
        </section>
      )}
    </BakeryPage>
  );
}
