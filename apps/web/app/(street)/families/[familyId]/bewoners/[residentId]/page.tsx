import { describeDay, describePrint, localeLabels } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { changePrinting, stopWriting } from '../../../../../../lib/family-actions';
import { loadFamily, loadLinkedResident } from '../../../../../../lib/family-api';
import { Confirm, HousePage, Pane } from '../../../../../(house)/house-page';
import styles from '../../../../../(house)/house.module.css';
import { ActionButton } from '../../../../action-button';
import street from '../../../../street.module.css';

export const metadata: Metadata = { title: 'Jullie steken hier het licht aan | Family Gazette' };

export default async function LinkedResidentPage(props: {
  params: Promise<{ familyId: string; residentId: string }>;
}) {
  const { familyId, residentId } = await props.params;
  const [family, resident] = await Promise.all([
    loadFamily(familyId),
    loadLinkedResident(familyId, residentId),
  ]);
  const { id, displayName, organizationName, siteName, organizationMayPrint, updatedAt } = resident;
  const manages = family.role === 'family_admin';
  return (
    <HousePage
      title={displayName}
      text={`${siteName}, ${organizationName}`}
      back={{ href: `/families/${family.id}`, label: 'Terug naar de straat' }}
      window={<Pane families={1} className={styles.wide} />}
    >
      <section className={styles.section}>
        <h2>Dankzij jullie brandt hier licht</h2>
        <p>
          {family.name} schrijft voor {displayName} sinds {describeDay(resident.linkedAt)}. De krant
          komt in het {localeLabels[resident.locale] ?? resident.locale}.
        </p>
        {family.status !== 'archived' && (
          <p>
            <Link href={`/families/${family.id}/krant/${id}`} className={street.button}>
              Krant klaarmaken
            </Link>
          </p>
        )}
      </section>
      <section className={street.option}>
        <h2>{describePrint(organizationMayPrint)}</h2>
        <p>
          {organizationMayPrint
            ? `${organizationName} mag jullie krant afdrukken en aan ${displayName} geven.`
            : `${organizationName} mag jullie krant nu niet zelf afdrukken.`}
        </p>
        {manages && (
          <ActionButton
            action={changePrinting.bind(null, family.id, id, updatedAt, !organizationMayPrint)}
            label={organizationMayPrint ? 'Trek dit in' : 'Sta afdrukken toe'}
          />
        )}
      </section>
      {manages && (
        <section className={street.option}>
          <h2>Stoppen</h2>
          <Confirm
            label={`Stop met schrijven voor ${displayName}`}
            text="De koppeling stopt meteen. Jullie eigen verhalen en foto’s blijven van jullie. Opnieuw beginnen kan met een nieuwe uitnodiging van het huis."
          >
            <ActionButton
              action={stopWriting.bind(null, family.id, id)}
              label="Ja, doe het licht uit"
            />
          </Confirm>
        </section>
      )}
    </HousePage>
  );
}
