'use client';

import type { Edition } from '@fgos/contracts';
import { useActionState } from 'react';
import { composeEdition, createEdition } from '../../lib/edition-actions';
import styles from './kiosk.module.css';

const Problem = ({ text }: { text: string | undefined }) =>
  text && (
    <p role="alert" className={styles.problem}>
      {text}
    </p>
  );

const TitleField = ({ value, hint }: { value: string; hint: string }) => (
  <label>
    Titel, als je wil
    <input name="title" maxLength={60} defaultValue={value} placeholder={hint} autoComplete="off" />
  </label>
);

const GroupingField = ({ value }: { value: string }) => (
  <fieldset>
    <legend>Hoofdstukken</legend>
    <label>
      <input type="radio" name="grouping" value="month" defaultChecked={value !== 'topic'} />
      Per maand
    </label>
    <label>
      <input type="radio" name="grouping" value="topic" defaultChecked={value === 'topic'} />
      Per onderwerp
    </label>
  </fieldset>
);

const titleHint = (book: boolean) => (book ? 'Het jaar van oma' : 'De Gazet van oma');

export function EditionForm(props: {
  familyId: string;
  type: 'gazette' | 'yearbook';
  receivers: readonly { id: string; displayName: string }[];
  values: { recipientId: string; periodStart: string; periodEnd: string };
}) {
  const { familyId, type, receivers } = props;
  const book = type === 'yearbook';
  const [{ values, problem }, send, pending] = useActionState(createEdition.bind(null, familyId), {
    errors: {},
    values: props.values,
  });
  return (
    <form action={send} className={styles.form}>
      <input type="hidden" name="publicationType" value={type} />
      <label>
        Voor wie
        <select name="recipientId" defaultValue={values.recipientId}>
          {receivers.map(({ id, displayName }) => (
            <option key={id} value={id}>
              {displayName}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.days}>
        <label>
          Berichten van
          <input type="date" name="periodStart" required defaultValue={values.periodStart} />
        </label>
        <label>
          tot en met
          <input type="date" name="periodEnd" required defaultValue={values.periodEnd} />
        </label>
      </div>
      <TitleField value={values.title ?? ''} hint={titleHint(book)} />
      {book && <GroupingField value={values.grouping ?? 'month'} />}
      <Problem text={problem} />
      <button type="submit" disabled={pending} className={styles.solid}>
        {pending ? 'Onderweg…' : book ? 'Maak het jaarboek op' : 'Maak de krant op'}
      </button>
    </form>
  );
}

/** Another title, or other chapters. That takes new pages. */
export function Recompose({
  edition,
}: {
  edition: Pick<Edition, 'id' | 'publicationType' | 'title' | 'grouping'>;
}) {
  const book = edition.publicationType === 'yearbook';
  const [{ values, problem }, send, pending] = useActionState(
    composeEdition.bind(null, edition.id),
    { errors: {}, values: { title: edition.title ?? '', grouping: edition.grouping } },
  );
  return (
    <details className={styles.ask}>
      <summary>{book ? 'Andere titel of hoofdstukken' : 'Andere titel'}</summary>
      <form action={send} className={styles.form}>
        <TitleField value={values.title ?? ''} hint={titleHint(book)} />
        {book && <GroupingField value={values.grouping ?? 'month'} />}
        <Problem text={problem} />
        <button type="submit" disabled={pending} className={styles.solid}>
          {pending ? 'Onderweg…' : 'Maak zo opnieuw op'}
        </button>
      </form>
    </details>
  );
}
