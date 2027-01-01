import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { changeSite, changeSiteStatus } from '../../../../../../lib/organization-actions';
import { loadManagedOrganization, loadSites } from '../../../../../../lib/organization-api';
import { ActionButton } from '../../../../../(street)/action-button';
import street from '../../../../../(street)/street.module.css';
import { SiteForm } from '../../../../forms';
import { HousePage, Pane } from '../../../../house-page';

export const metadata: Metadata = { title: 'Huis aanpassen | Family Gazette' };

export default async function SitePage(props: {
  params: Promise<{ organizationId: string; siteId: string }>;
}) {
  const { organizationId, siteId } = await props.params;
  const [organization, sites] = await Promise.all([
    loadManagedOrganization(organizationId),
    loadSites(organizationId),
  ]);
  const site = sites.find(({ id }) => id === siteId);
  if (!site) notFound();
  const { id, name, residentCount, updatedAt } = site;
  return (
    <HousePage
      title={`${name} aanpassen`}
      back={{ href: `/organisaties/${organization.id}?huis=${id}`, label: 'Terug naar het huis' }}
      window={<Pane families={residentCount > 0 ? 1 : 0} />}
    >
      <SiteForm action={changeSite.bind(null, organization.id, id, updatedAt)} site={site} />
      <section className={street.option}>
        <h2>{name} sluiten</h2>
        {residentCount > 0 ? (
          <p>
            Dat kan zodra hier niemand meer woont. Geef de bewoners eerst een ander huis, of haal
            hen uit dit huis.
          </p>
        ) : (
          <>
            <p>Er wordt niets gewist. Je kunt het huis later weer openen.</p>
            <ActionButton
              action={changeSiteStatus.bind(null, organization.id, id, updatedAt, 'archived')}
              label={`Sluit ${name}`}
            />
          </>
        )}
      </section>
    </HousePage>
  );
}
