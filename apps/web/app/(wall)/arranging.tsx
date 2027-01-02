'use client';

import {
  arrangementNames,
  arrangementText,
  type EditionPageArrangements,
  wholePhotosText,
} from '@fgos/contracts';
import { useActionState, useState } from 'react';
import type { FormAction } from '../../lib/form-state';
import { Sketch } from './sketch';
import styles from './wall.module.css';

/** The page in its frame, and next to it every other way in which it can hang. */
export function Arranging(props: { page: EditionPageArrangements; action: FormAction }) {
  const { page, action } = props;
  const { arrangement, options } = page;
  const [chosen, setChosen] = useState(arrangement);
  const [{ problem }, send, pending] = useActionState(action, { errors: {}, values: {} });
  const shown = options.find((option) => option.arrangement === chosen) ?? options[0];
  const whole = wholePhotosText(page.photoCount);
  if (!shown) return null;
  return (
    <div className={styles.inner}>
      <div className={styles.frame}>
        <Sketch
          sketch={shown.sketch}
          page={page}
          label={`Bladzijde ${page.page}, ${arrangementNames[shown.arrangement]}`}
        />
      </div>
      <form action={send} className={styles.choice}>
        <h1>Hoe hangt bladzijde {page.page}?</h1>
        <p>{arrangementText(page)}</p>
        {options.length > 1 && (
          <fieldset className={styles.options}>
            <legend className={styles.hidden}>Indeling van bladzijde {page.page}</legend>
            {options.map(({ arrangement: name, sketch }) => (
              <label key={name}>
                <input
                  type="radio"
                  name="arrangement"
                  value={name}
                  checked={name === chosen}
                  onChange={() => setChosen(name)}
                />
                <span aria-hidden="true">
                  <Sketch sketch={sketch} page={page} label="" />
                </span>
                {arrangementNames[name]}
              </label>
            ))}
          </fieldset>
        )}
        {whole && (
          <p className={styles.whole}>
            <img src="/drawings/good-lamp.svg" width={30} height={30} alt="" />
            {whole}
          </p>
        )}
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        )}
        <div className={styles.actions}>
          <button type="submit" disabled={pending} className={styles.solid}>
            {pending ? 'Onderweg…' : 'Zo is het goed'}
          </button>
          {options.length > 1 && (
            // A radio button that is chosen is sent as well; the last value with this name counts.
            <button
              type="submit"
              name="arrangement"
              value=""
              disabled={pending}
              className={styles.link}
            >
              Laat de krant kiezen
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
