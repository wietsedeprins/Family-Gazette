import type { Metadata } from 'next';
import { closingDayOptions } from '@fgos/contracts';
import { changeClosingDay } from '../../../../../lib/birthday-actions';
import { changeFamilyStatus, renameFamily } from '../../../../../lib/family-actions';
import { loadManagedFamily } from '../../../../../lib/family-api';
import { PostForm } from '../../../../(post)/post-form';
import { ActionButton } from '../../../action-button';
import { StreetPage } from '../../../street-page';
import styles from '../../../street.module.css';

export const metadata: Metadata = { title: 'Instellingen van de familie | Family Gazette' };

export default async function SettingsPage(props: { params: Promise<{ familyId: string }> }) {
  const family = await loadManagedFamily((await props.params).familyId);
  const { id, name, status, updatedAt, closingDay } = family;
  return (
    <StreetPage
      title="Instellingen van de familie"
      back={{ href: `/families/${id}`, label: 'Terug naar de straat' }}
      houses={[3, 4, 5]}
    >
      <PostForm
        action={renameFamily.bind(null, id, updatedAt)}
        submit="Bewaar de naam"
        initial={{ name }}
        fields={[{ name: 'name', label: 'Naam van de familie, zoals in de krant' }]}
      />
      {status !== 'archived' && (
        <section className={styles.option}>
          <h2>Wanneer sluit de krant?</h2>
          <p>
            Wie nog niets schreef, krijgt een paar dagen ervoor een mailtje. De dag sluit niets af:
            een late foto kan er altijd nog bij.
          </p>
          <PostForm
            action={changeClosingDay.bind(null, id, updatedAt)}
            submit="Bewaar de dag"
            initial={{ closingDay: closingDay === null ? '' : String(closingDay) }}
            fields={[{ name: 'closingDay', label: 'Elke maand op', options: closingDayOptions }]}
          />
        </section>
      )}
      {status === 'active' && (
        <section className={styles.option}>
          <h2>Even geen krant</h2>
          <p>De straat en de redactie blijven zoals ze zijn, tot je de krant weer start.</p>
          <ActionButton
            action={changeFamilyStatus.bind(null, id, updatedAt, 'paused')}
            label="Zet de krant stil"
          />
        </section>
      )}
      {status !== 'archived' && (
        <section className={styles.option}>
          <h2>De familie opheffen</h2>
          <p>
            Niemand kan dan nog iets toevoegen of wijzigen. Er wordt niets gewist, en je kunt de
            straat later weer openen.
          </p>
          <ActionButton
            action={changeFamilyStatus.bind(null, id, updatedAt, 'archived')}
            label={`Hef ${name} op`}
          />
        </section>
      )}
    </StreetPage>
  );
}
