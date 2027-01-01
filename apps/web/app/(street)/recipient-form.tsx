import {
  countryLabels,
  deliveryModeLabels,
  localeLabels,
  type Recipient,
  recipientFormValues,
} from '@fgos/contracts';
import type { ReactNode } from 'react';
import type { FormAction } from '../../lib/form-state';
import { PostForm } from '../(post)/post-form';

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export function RecipientForm(props: {
  action: FormAction;
  recipient?: Recipient;
  children?: ReactNode;
}) {
  const { action, recipient, children } = props;
  const country = recipient?.address?.countryCode ?? 'BE';
  return (
    <PostForm
      action={action}
      submit="Bewaar dit adres"
      initial={{
        countryCode: country,
        deliveryMode: 'print',
        ...(recipient && recipientFormValues(recipient)),
      }}
      fields={[
        { name: 'displayName', label: 'Naam in de krant, zoals Oma Jeanne' },
        { name: 'postalName', label: 'Naam op de envelop, als die anders is', optional: true },
        { name: 'line1', label: 'Straat en nummer' },
        { name: 'line2', label: 'Bus, verdieping of kamer', optional: true },
        { name: 'postalCode', label: 'Postcode', narrow: true },
        { name: 'city', label: 'Gemeente', narrow: true },
        {
          name: 'countryCode',
          label: 'Land',
          narrow: true,
          // The API may hold a country that is not in our list; saving must not change it.
          options: options({ [country]: country, ...countryLabels }),
        },
        { name: 'region', label: 'Staat of provincie', optional: true, narrow: true },
        { name: 'locale', label: 'Taal van de krant', options: options(localeLabels) },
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
