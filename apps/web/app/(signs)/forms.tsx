'use client';

import { type Translation, translationMaxLength } from '@fgos/contracts';
import { useActionState } from 'react';
import { allowOutsideHelp, improve, suggestLayout } from '../../lib/assistance-actions';
import styles from './signs.module.css';

const Problem = ({ text }: { text: string | undefined }) =>
  text && (
    <p role="alert" className={styles.problem}>
      {text}
    </p>
  );

/** Better words for a translation. Closes by itself, because a saved text comes with a new key. */
export function Improve({ translation }: { translation: Translation }) {
  const [state, send, pending] = useActionState(improve.bind(null, translation), {
    errors: {},
    values: {},
  });
  return (
    <details className={styles.improve}>
      <summary>Zelf verbeteren</summary>
      <form action={send}>
        <label htmlFor="vertaling">Jouw vertaling</label>
        <textarea
          id="vertaling"
          name="body"
          lang={translation.locale}
          rows={5}
          required
          maxLength={translationMaxLength}
          defaultValue={state.values.body ?? translation.body ?? ''}
        />
        <Problem text={state.problem} />
        <button type="submit" disabled={pending} className={styles.solid}>
          {pending ? 'Onderweg…' : 'Bewaar mijn vertaling'}
        </button>
      </form>
    </details>
  );
}

export function LayoutForm(props: {
  familyId: string;
  recipientId: string;
  period: { periodStart: string; periodEnd: string };
  again: boolean;
}) {
  const { familyId, recipientId, period, again } = props;
  const [state, send, pending] = useActionState(suggestLayout.bind(null, familyId, recipientId), {
    errors: {},
    values: period,
  });
  return (
    <form action={send} className={styles.period}>
      <label>
        Berichten van
        <input
          type="date"
          name="periodStart"
          required
          defaultValue={state.values.periodStart ?? period.periodStart}
        />
      </label>
      <label>
        tot en met
        <input
          type="date"
          name="periodEnd"
          required
          defaultValue={state.values.periodEnd ?? period.periodEnd}
        />
      </label>
      <button type="submit" disabled={pending} className={again ? styles.quiet : styles.dark}>
        {pending ? 'Onderweg…' : again ? 'Vraag nieuwe voorstellen' : 'Vraag voorstellen'}
      </button>
      <Problem text={state.problem} />
    </form>
  );
}

export function OutsideSwitch({ tenantId, on }: { tenantId: string; on: boolean }) {
  const [state, send, pending] = useActionState(allowOutsideHelp.bind(null, tenantId, !on), {
    errors: {},
    values: {},
  });
  return (
    <form action={send}>
      <button
        type="submit"
        role="switch"
        aria-checked={on}
        aria-label="Hulp van buitenaf"
        disabled={pending}
        className={styles.switch}
      >
        <span aria-hidden="true" />
        {on ? 'Staat aan' : 'Staat uit'}
      </button>
      <Problem text={state.problem} />
    </form>
  );
}
