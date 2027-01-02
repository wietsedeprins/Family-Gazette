'use client';

import { supportSpans } from '@fgos/contracts';
import { useActionState, useState } from 'react';
import { borrowKey } from '../../lib/admin-actions';
import type { FormState } from '../../lib/form-state';
import { askDeletion } from '../../lib/privacy-actions';
import styles from './keys.module.css';

const Problem = ({ text, id }: { text: string | undefined; id?: string }) =>
  text && (
    <p role="alert" id={id} className={styles.problem}>
      {text}
    </p>
  );

const empty: FormState = { errors: {}, values: {} };

export function BorrowForm({ familyId }: { familyId: string }) {
  const [{ values, errors, problem }, send, pending] = useActionState(
    borrowKey.bind(null, familyId),
    empty,
  );
  const [minutes, setMinutes] = useState('60');
  const span = supportSpans.find(({ value }) => value === minutes)?.label ?? '';
  return (
    <form action={send} className={styles.form}>
      <div>
        <label htmlFor="reden">Waarom kijk je mee?</label>
        <textarea
          id="reden"
          name="reason"
          rows={3}
          required
          minLength={10}
          maxLength={500}
          defaultValue={values.reason}
          aria-invalid={errors.reason ? true : undefined}
          aria-describedby={errors.reason ? 'reden-fout' : 'reden-uitleg'}
        />
        <p id="reden-uitleg">De familie leest dit woord voor woord.</p>
        <Problem text={errors.reason} id="reden-fout" />
      </div>
      <fieldset className={styles.spans}>
        <legend>Hoelang heb je nodig?</legend>
        {supportSpans.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name="minutes"
              value={value}
              checked={value === minutes}
              onChange={() => setMinutes(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div>
        <h2>Dit zie je dan</h2>
        <ul>
          <li>De leden en de adressen</li>
          <li>Welke kranten er zijn, en de bestellingen</li>
          <li>Het abonnement en de betalingen</li>
        </ul>
        <p>De chat, de foto’s en de berichten blijven dicht. Ook voor ons.</p>
      </div>
      <Problem text={problem} />
      <button type="submit" disabled={pending} className={styles.button}>
        {pending ? 'Onderweg…' : `Leen de sleutel voor ${span}`}
      </button>
    </form>
  );
}

export function DeletionForm() {
  const [{ errors, problem }, send, pending] = useActionState(askDeletion, empty);
  return (
    <form action={send} className={styles.form}>
      <div>
        <label htmlFor="wachtwoord">Je wachtwoord</label>
        <input
          id="wachtwoord"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? 'wachtwoord-fout' : undefined}
        />
        <Problem text={errors.password} id="wachtwoord-fout" />
      </div>
      <Problem text={problem} />
      <button type="submit" disabled={pending} className={styles.button}>
        {pending ? 'Onderweg…' : 'Ja, verwijder mijn account'}
      </button>
    </form>
  );
}
