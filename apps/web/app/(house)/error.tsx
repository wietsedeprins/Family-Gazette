'use client';

import { describeProblem } from '@fgos/contracts';
import street from '../(street)/street.module.css';
import { HousePage, Pane } from './house-page';

export default function HouseError({ reset }: { reset: () => void }) {
  return (
    <HousePage
      title="Het licht is even uit"
      back={{ href: '/families', label: 'Mijn brievenbussen' }}
      window={<Pane />}
    >
      <p role="alert">{describeProblem(undefined)}</p>
      <button type="button" onClick={reset} className={street.button}>
        Probeer opnieuw
      </button>
    </HousePage>
  );
}
