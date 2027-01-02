'use client';

import {
  afterWithdrawal,
  type CalendarLeaf,
  confirmWithdrawLabel,
  dayText,
  formatMoney,
  momentText,
  type Withdrawal,
} from '@fgos/contracts';
import Link from 'next/link';
import { type ReactNode, useActionState, useEffect, useRef } from 'react';
import { withdraw, type WithdrawalState } from '../../../lib/withdrawal-actions';
import { Calendar } from '../calendar';
import styles from '../calendar.module.css';

interface Values {
  name: string;
  email: string;
  purchase: string;
}

/** The form with the calendar next to it, and after that the leaf that was torn off. */
export function Withdrawing(props: {
  values: Values;
  signedIn: boolean;
  today: CalendarLeaf;
  calendar: ReactNode;
  children: ReactNode;
}) {
  const { values, signedIn, today, calendar, children } = props;
  const [state, send, pending] = useActionState<WithdrawalState, FormData>(withdraw, {
    errors: {},
    values: { ...values },
  });
  const { done } = state;
  return (
    <div className={styles.page} data-done={done ? true : undefined}>
      <header className={`${styles.wide} ${styles.header}`}>
        <Link href="/" className={styles.logo}>
          Family Gazette
        </Link>
        {signedIn ? (
          <Link href="/families">Mijn brievenbussen</Link>
        ) : (
          <Link href="/inloggen">Inloggen</Link>
        )}
      </header>
      <main>
        {done ? (
          <Done withdrawal={done} today={today} />
        ) : (
          <>
            <div className={`${styles.wide} ${styles.pair}`}>
              <div className={styles.pad}>{calendar}</div>
              <div className={styles.words}>
                <h1>Toch maar niet?</h1>
                <p>Je hebt 14 dagen bedenktijd. Een reden hoeft niet.</p>
                <WithdrawalForm state={state} send={send} pending={pending} />
              </div>
            </div>
            {children}
          </>
        )}
      </main>
    </div>
  );
}

const fields = [
  { name: 'name', label: 'Je naam', type: 'text', autoComplete: 'name' },
  { name: 'email', label: 'Je e-mailadres', type: 'email', autoComplete: 'email' },
  {
    name: 'purchase',
    label: 'Welke aankoop? Het nummer staat op je betaalbewijs',
    type: 'text',
    autoComplete: 'off',
  },
] as const;

/** Works before, and without, JavaScript. */
function WithdrawalForm(props: {
  state: WithdrawalState;
  send: (form: FormData) => void;
  pending: boolean;
}) {
  const { state, send, pending } = props;
  return (
    <form action={send} className={`${styles.torn} ${styles.form}`} noValidate>
      {state.problem && (
        <p role="alert" className={styles.problem}>
          {state.problem}
        </p>
      )}
      {fields.map(({ name, label, ...input }) => {
        const error = state.errors[name];
        return (
          <div key={name}>
            <label htmlFor={name}>{label}</label>
            <input
              {...input}
              id={name}
              name={name}
              defaultValue={state.values[name]}
              required
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${name}-error` : undefined}
            />
            {error && (
              <p id={`${name}-error`} role="alert" className={styles.error}>
                {error}
              </p>
            )}
          </div>
        );
      })}
      <div className={styles.send}>
        <button type="submit" disabled={pending}>
          {pending ? 'Even wachten…' : confirmWithdrawLabel}
        </button>
        <span>Je krijgt meteen een bewijs per mail.</span>
      </div>
    </form>
  );
}

function Done({ withdrawal, today }: { withdrawal: Withdrawal; today: CalendarLeaf }) {
  const { receivedAt, purchase, email, refund } = withdrawal;
  const title = useRef<HTMLHeadingElement>(null);
  // The form is gone, so whoever used it starts reading here.
  useEffect(() => title.current?.focus(), []);
  const facts = [
    ['Ontvangen', momentText(receivedAt)],
    ['Aankoop', purchase],
    [
      'Terug naar jou',
      refund
        ? `${formatMoney(refund.amountMinor, refund.currency)}, ten laatste op ${dayText(refund.latestOn)}`
        : 'We zoeken je aankoop op en laten je snel iets weten',
    ],
    ['Bewijs gestuurd naar', email],
  ];
  return (
    <div className={`${styles.wide} ${styles.pair}`}>
      <div className={styles.words}>
        <h1 ref={title} tabIndex={-1}>
          Afgescheurd en klaar
        </h1>
        <p role="status">We hebben je herroeping goed ontvangen.</p>
        <div className={styles.torn}>
          <dl>
            {facts.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>
            {refund
              ? afterWithdrawal
              : 'Klopt het nummer niet? Dat is niet erg. Je herroeping telt, en iemand van ons kijkt ze na.'}
          </p>
        </div>
      </div>
      <div className={styles.pad} data-tilted>
        <Calendar head={today.month} number={today.number} foot="herroepen" />
      </div>
    </div>
  );
}
