'use client';

import { type ReactNode, useActionState } from 'react';
import type { FormState } from '../../lib/actions';
import styles from './post.module.css';

interface Field {
  name: string;
  label: string;
  type?: 'email' | 'password';
  autoComplete?: string;
}

interface Choice {
  name: string;
  legend: string;
  options: { value: string; label: string }[];
}

/** The written side of the postcard. Works before, and without, JavaScript. */
export function PostForm(props: {
  action: (previous: FormState, form: FormData) => Promise<FormState>;
  fields: Field[];
  choice?: Choice;
  submit: string;
  children?: ReactNode;
}) {
  const { action, fields, choice, submit, children } = props;
  const [state, send, pending] = useActionState(action, { errors: {}, values: {} });
  const chosen = choice && (state.values[choice.name] ?? choice.options[0]?.value);

  return (
    <form action={send} className={styles.form} noValidate>
      {state.problem && (
        <p role="alert" className={styles.problem}>
          {state.problem}
        </p>
      )}
      {choice && (
        <fieldset className={styles.choice}>
          <legend>{choice.legend}</legend>
          {choice.options.map(({ value, label }) => (
            <label key={value}>
              <input
                type="radio"
                name={choice.name}
                value={value}
                defaultChecked={value === chosen}
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      {fields.map(({ name, label, type = 'text', autoComplete }) => {
        const error = state.errors[name];
        return (
          <div key={name} className={styles.field}>
            <label htmlFor={name}>{label}</label>
            <input
              id={name}
              name={name}
              type={type}
              autoComplete={autoComplete}
              defaultValue={state.values[name]}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${name}-error` : undefined}
              required
            />
            {error && (
              <p id={`${name}-error`} role="alert" className={styles.error}>
                {error}
              </p>
            )}
          </div>
        );
      })}
      <div className={styles.actions}>
        <button type="submit" disabled={pending} className={styles.button}>
          {pending ? 'Onderweg…' : submit}
        </button>
        {children}
      </div>
    </form>
  );
}
