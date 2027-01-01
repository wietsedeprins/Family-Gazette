'use client';

import { describeProblem } from '@fgos/contracts';
import { StreetPage } from './street-page';
import styles from './street.module.css';

export default function StreetError({ reset }: { reset: () => void }) {
  return (
    <StreetPage
      title="Het licht is even uit"
      back={{ href: '/families', label: 'Mijn brievenbussen' }}
      houses={[undefined]}
    >
      <p role="alert">{describeProblem(undefined)}</p>
      <button type="button" onClick={reset} className={styles.button}>
        Probeer opnieuw
      </button>
    </StreetPage>
  );
}
