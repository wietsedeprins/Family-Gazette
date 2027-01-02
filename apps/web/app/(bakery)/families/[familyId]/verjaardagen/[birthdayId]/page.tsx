import {
  birthdayPageSchema,
  birthdayValues,
  dayOf,
  describeBirthday,
  mayKeepBirthdays,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { changeBirthday, removeBirthday } from '../../../../../../lib/birthday-actions';
import { load, loadFamily } from '../../../../../../lib/family-api';
import { ActionButton } from '../../../../../(street)/action-button';
import { BakeryPage, Cake } from '../../../../bakery';
import styles from '../../../../bakery.module.css';
import { BirthdayForm } from '../../../../birthday-form';

export const metadata: Metadata = { title: 'Verjaardag aanpassen | Family Gazette' };

async function find(familyId: string, birthdayId: string) {
  let from = '';
  // A family keeps at most 200 of them, so this takes two rounds at most.
  for (;;) {
    const path = `/families/${encodeURIComponent(familyId)}/birthdays?limit=100${from}`;
    const { items, nextCursor } = await load(path, birthdayPageSchema);
    const found = items.find(({ id }) => id === birthdayId);
    if (found) return found;
    if (!nextCursor) notFound();
    from = `&cursor=${encodeURIComponent(nextCursor)}`;
  }
}

export default async function BirthdayPage(props: {
  params: Promise<{ familyId: string; birthdayId: string }>;
}) {
  const { familyId, birthdayId } = await props.params;
  const family = await loadFamily(familyId);
  if (!mayKeepBirthdays(family.role) || family.status === 'archived') notFound();
  const birthday = await find(family.id, birthdayId);
  const { title, when, age } = describeBirthday(birthday, dayOf(new Date()));
  return (
    <BakeryPage
      title={title}
      text={when}
      back={{ href: `/families/${family.id}/verjaardagen`, label: 'Terug naar de taarten' }}
      aside={<Cake age={age} index={0} className={styles.tin ?? ''} />}
    >
      <div className={styles.bench}>
        <div className={styles.wide}>
          <div className={styles.order}>
            <BirthdayForm
              action={changeBirthday.bind(null, family.id, birthday.id, birthday.updatedAt)}
              submit="Bewaar"
              initial={birthdayValues(birthday)}
            />
            <ActionButton
              action={removeBirthday.bind(null, family.id, birthday.id)}
              label="Haal deze verjaardag weg"
            />
          </div>
        </div>
      </div>
    </BakeryPage>
  );
}
