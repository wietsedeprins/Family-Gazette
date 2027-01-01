'use client';

import { useActionState } from 'react';
import type { FormState } from '../../lib/form-state';
import styles from './street.module.css';

/** One thing to do, without fields. Says it beside the button when that was refused. */
export function ActionButton(props: {
  action: (previous: FormState) => Promise<FormState>;
  label: string;
  /** What a screen reader says, when the label alone does not tell what it is about. */
  description?: string;
  solid?: boolean;
}) {
  const [state, send, pending] = useActionState(props.action, { errors: {}, values: {} });
  return (
    <form action={send} className={styles.single}>
      <button
        type="submit"
        disabled={pending}
        className={props.solid ? styles.button : styles.link}
        data-solid={props.solid || undefined}
        aria-label={props.description}
      >
        {pending ? 'Onderweg…' : props.label}
      </button>
      {state.problem && (
        <p role="alert" className={styles.problem}>
          {state.problem}
        </p>
      )}
    </form>
  );
}
