'use client';

import { useActionState } from 'react';
import type { FormAction } from '../../../../../lib/form-state';
import street from '../../../../(street)/street.module.css';
import styles from '../../../house.module.css';

/** Two separate yeses, and neither is given beforehand. */
export function ConsentForm(props: {
  action: FormAction;
  residentName: string;
  organizationName: string;
  families: { id: string; name: string }[];
}) {
  const { residentName, organizationName, families } = props;
  const [state, send, pending] = useActionState(props.action, { errors: {}, values: {} });
  const [only] = families;
  return (
    <form action={send} className={styles.answer} noValidate>
      {state.problem && (
        <p role="alert" className={street.problem}>
          {state.problem}
        </p>
      )}
      {families.length === 1 && only ? (
        <input type="hidden" name="familyId" value={only.id} />
      ) : (
        <label className={styles.pick}>
          Welke familie schrijft?
          <select key={state.values.familyId} name="familyId" defaultValue={state.values.familyId}>
            {families.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={styles.check}>
        <input
          type="checkbox"
          name="agrees"
          required
          defaultChecked={state.values.agrees === 'on'}
          aria-invalid={state.errors.agrees ? true : undefined}
          aria-describedby={state.errors.agrees ? 'agrees-error' : undefined}
        />
        {families.length === 1 && only ? only.name : 'Deze familie'} schrijft voor {residentName}.{' '}
        {organizationName} ziet de naam van onze familie.
      </label>
      {state.errors.agrees && (
        <p id="agrees-error" role="alert" className={styles.error}>
          {state.errors.agrees}
        </p>
      )}
      <label className={styles.check}>
        <input
          type="checkbox"
          name="organizationMayPrint"
          defaultChecked={state.values.organizationMayPrint === 'on'}
        />
        {organizationName} mag onze krant afdrukken en bezorgen. Dit hoeft niet.
      </label>
      <p>Stoppen kan altijd, met één tik.</p>
      <button type="submit" disabled={pending} className={street.button}>
        {pending ? 'Onderweg…' : 'Steek het licht aan'}
      </button>
    </form>
  );
}
