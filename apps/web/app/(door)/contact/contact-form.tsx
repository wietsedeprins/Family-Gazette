'use client';

import { contactTopicLabels, contactTopicSchema } from '@fgos/contracts';
import Link from 'next/link';
import { useActionState } from 'react';
import { askQuestion } from '../../../lib/contact-actions';
import styles from '../door.module.css';

/** A panel of doorbells with a letter below it. Works before, and without, JavaScript. */
export function ContactForm() {
  const [state, send, pending] = useActionState(askQuestion, { errors: {}, values: {} });
  const chosen = state.values.topic ?? contactTopicSchema.options[0];
  const shared = (name: string) => ({
    id: name,
    name,
    defaultValue: state.values[name],
    required: true,
    'aria-invalid': state.errors[name] ? true : undefined,
    'aria-describedby': state.errors[name] ? `${name}-error` : undefined,
  });
  const error = (name: string) =>
    state.errors[name] && (
      <p id={`${name}-error`} role="alert" className={styles.error}>
        {state.errors[name]}
      </p>
    );

  return (
    <form action={send} className={styles.plate} noValidate>
      {state.problem && (
        <p role="alert" className={styles.problem}>
          {state.problem}
        </p>
      )}
      <fieldset className={styles.topics}>
        <legend>Waarover gaat het?</legend>
        {contactTopicSchema.options.map((topic) => (
          // The key makes a refused form show the bell again that was pressed before.
          <label key={`${topic} ${chosen}`}>
            <input type="radio" name="topic" value={topic} defaultChecked={topic === chosen} />
            <span>{contactTopicLabels[topic]}</span>
          </label>
        ))}
      </fieldset>
      <div className={styles.fields}>
        <div>
          <label htmlFor="name">Je naam</label>
          <input {...shared('name')} autoComplete="name" />
          {error('name')}
        </div>
        <div>
          <label htmlFor="email">Je e-mailadres</label>
          <input {...shared('email')} type="email" autoComplete="email" />
          {error('email')}
        </div>
      </div>
      <div>
        <label htmlFor="message">Je bericht</label>
        <textarea {...shared('message')} rows={5} maxLength={4_000} />
        {error('message')}
      </div>
      <div className={styles.send}>
        <button type="submit" disabled={pending} className={styles.button}>
          {pending ? 'Even wachten…' : 'Bel aan'}
        </button>
        <span>
          We gebruiken je adres alleen om te antwoorden. <Link href="/privacy">Meer daarover</Link>
        </span>
      </div>
    </form>
  );
}
