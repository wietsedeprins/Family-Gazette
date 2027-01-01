import type { Metadata } from 'next';
import {
  archiveResident,
  changeResident,
  changeResidentStatus,
} from '../../../../../../../lib/organization-actions';
import { loadManagedResident, loadManagedSites } from '../../../../../../../lib/organization-api';
import { notFound } from 'next/navigation';
import { ActionButton } from '../../../../../../(street)/action-button';
import street from '../../../../../../(street)/street.module.css';
import { ResidentForm } from '../../../../../forms';
import { Confirm, HousePage, Pane } from '../../../../../house-page';

export const metadata: Metadata = { title: 'Bewoner aanpassen | Family Gazette' };

export default async function ChangeResidentPage(props: {
  params: Promise<{ organizationId: string; residentId: string }>;
}) {
  const { organizationId, residentId } = await props.params;
  const [resident, sites] = await Promise.all([
    loadManagedResident(organizationId, residentId),
    loadManagedSites(organizationId),
  ]);
  if (resident.status === 'archived') notFound();
  const { id, displayName, siteId, updatedAt } = resident;
  const paused = resident.status === 'paused';
  return (
    <HousePage
      title={`Het raam van ${displayName}`}
      back={{ href: `/organisaties/${organizationId}/bewoners/${id}`, label: 'Terug' }}
      window={
        <Pane families={resident.linkedFamilyCount} waiting={resident.openInvitationCount > 0} />
      }
    >
      <ResidentForm
        action={changeResident.bind(null, organizationId, id, updatedAt)}
        sites={sites}
        resident={resident}
      />
      <section className={street.option}>
        <h2>{paused ? 'De krant staat even stil' : 'Even geen krant'}</h2>
        <p>
          {paused
            ? 'De koppelingen met families zijn gebleven.'
            : 'Bijvoorbeeld tijdens een verblijf elders. De koppelingen met families blijven.'}
        </p>
        <ActionButton
          action={changeResidentStatus.bind(
            null,
            organizationId,
            id,
            updatedAt,
            paused ? 'active' : 'paused',
          )}
          label={paused ? 'Start de krant weer' : 'Zet de krant stil'}
        />
      </section>
      <section className={street.option}>
        <h2>Woont hier niet meer</h2>
        <Confirm
          label={`Sluit het raam van ${displayName}`}
          text="Alle koppelingen en uitnodigingen stoppen meteen. De families krijgen die koppeling niet vanzelf terug."
        >
          <ActionButton
            action={archiveResident.bind(null, organizationId, id, siteId)}
            label="Ja, sluit dit raam"
          />
        </Confirm>
      </section>
    </HousePage>
  );
}
