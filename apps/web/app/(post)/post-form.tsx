'use client';

import { type ReactNode, useActionState } from 'react';
import type { FormAction } from '../../lib/form-state';
import styles from './post.module.css';

interface Option {
  value: string;
  label: string;
}

interface Field {
  name: string;
  label: string;
  type?: 'email' | 'password';
  autoComplete?: string;
  optional?: boolean;
  /** Two narrow fields share a line. */
  narrow?: boolean;
  /** Makes it a list to choose from. */
  options?: Option[];
}

interface Choice {
  name: string;
  legend: string;
  options: Option[];
  /** Few short options, side by side below the fields. */
  segmented?: boolean;
}

/** The written side of the postcard. Works before, and without, JavaScript. */
export function PostForm(props: {
  action: FormAction;
  fields: Field[];
  choice?: Choice;
  submit: string;
  /** What is already filled in when the form opens. */
  initial?: Record<string, string>;
  children?: ReactNode;
}) {
  const { action, fields, choice, submit, initial = {}, children } = props;
  const [state, send, pending] = useActionState(action, { errors: {}, values: initial });
  const chosen = choice && (state.values[choice.name] ?? choice.options[0]?.value);

  const question = choice && (
    <fieldset className={choice.segmented ? styles.segments : styles.choice}>
      <legend>{choice.legend}</legend>
      {choice.options.map(({ value, label }) => (
        <label key={value}>
          <input type="radio" name={choice.name} value={value} defaultChecked={value === chosen} />
          {label}
        </label>
      ))}
    </fieldset>
  );

  return (
    <form action={send} className={styles.form} noValidate>
      {state.problem && (
        <p role="alert" className={styles.problem}>
          {state.problem}
        </p>
      )}
      {choice && !choice.segmented && question}
      <div className={styles.fields}>
        {fields.map(({ name, label, type = 'text', autoComplete, optional, narrow, options }) => {
          const error = state.errors[name];
          const shared = {
            id: name,
            name,
            autoComplete,
            defaultValue: state.values[name],
            'aria-invalid': error ? true : undefined,
            'aria-describedby': error ? `${name}-error` : undefined,
            required: !optional,
          };
          return (
            <div key={name} className={narrow ? `${styles.field} ${styles.narrow}` : styles.field}>
              <label htmlFor={name}>{label}</label>
              {options ? (
                // The key makes a refused form show the choice again that was made before.
                <select key={state.values[name]} {...shared}>
                  {options.map(({ value, label: text }) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              ) : (
                <input {...shared} type={type} />
              )}
              {error && (
                <p id={`${name}-error`} role="alert" className={styles.error}>
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {choice?.segmented && question}
      <div className={styles.actions}>
        <button type="submit" disabled={pending} className={styles.button}>
          {pending ? 'Onderweg…' : submit}
        </button>
        {children}
      </div>
    </form>
  );
}
