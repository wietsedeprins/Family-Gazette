import {
  consentGiverOptions,
  countryLabels,
  deliveryModeLabels,
  localeLabels,
  type Resident,
  residentFormValues,
  type Site,
  siteField,
  siteFormValues,
  siteRoleOptions,
} from '@fgos/contracts';
import type { ReactNode } from 'react';
import type { FormAction } from '../../lib/form-state';
import { PostForm } from '../(post)/post-form';

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export const siteFieldsFor = (sites: Site[]) =>
  sites.map(({ id, name }) => ({ name: siteField(id), label: name, options: siteRoleOptions }));

export function SiteForm({ action, site }: { action: FormAction; site?: Site }) {
  const country = site?.address.countryCode ?? 'BE';
  return (
    <PostForm
      action={action}
      submit="Bewaar dit huis"
      initial={{ countryCode: country, ...(site && siteFormValues(site)) }}
      fields={[
        { name: 'name', label: 'Naam van het huis, zoals Lindehof' },
        { name: 'line1', label: 'Straat en nummer' },
        { name: 'line2', label: 'Bus of gebouw', optional: true },
        { name: 'postalCode', label: 'Postcode', narrow: true },
        { name: 'city', label: 'Gemeente', narrow: true },
        {
          name: 'countryCode',
          label: 'Land',
          narrow: true,
          options: options({ [country]: country, ...countryLabels }),
        },
        { name: 'region', label: 'Staat of provincie', optional: true, narrow: true },
      ]}
    />
  );
}

/** Only what the gazette needs. There is no place for anything about care or health. */
export function ResidentForm(props: {
  action: FormAction;
  sites: Site[];
  siteId?: string | undefined;
  resident?: Resident;
  children?: ReactNode;
}) {
  const { action, sites, siteId, resident, children } = props;
  return (
    <PostForm
      action={action}
      submit={resident ? 'Bewaar dit' : 'Zet het raam open'}
      initial={{
        siteId: siteId ?? sites[0]?.id ?? '',
        deliveryMode: 'print',
        ...(resident && residentFormValues(resident)),
      }}
      fields={[
        { name: 'displayName', label: 'Naam in de krant, zoals Jeanne Peeters' },
        {
          name: 'siteId',
          label: 'Huis',
          narrow: true,
          options: sites.map(({ id, name }) => ({ value: id, label: name })),
        },
        { name: 'room', label: 'Kamer', optional: true, narrow: true },
        { name: 'locale', label: 'Taal van de krant', options: options(localeLabels) },
        ...(resident
          ? []
          : [
              {
                name: 'consentGivenBy',
                label: 'Wie vroeg om de krant?',
                options: consentGiverOptions(),
              },
            ]),
      ]}
      choice={{
        name: 'deliveryMode',
        legend: 'Hoe komt de krant?',
        options: options(deliveryModeLabels),
        segmented: true,
      }}
    >
      {children}
    </PostForm>
  );
}
