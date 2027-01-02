import type { ApiEnv } from '@fgos/config';
import type { Company } from '@fgos/contracts';

export type CompanyEnv = Pick<
  ApiEnv,
  'CONTACT_EMAIL' | 'CONTACT_PHONE' | 'SELLER_NAME' | 'SELLER_ADDRESS' | 'SELLER_VAT_NUMBER'
>;

/** Who is behind the website and the gazette. What nobody filled in is null, and never a guess. */
export const companyOf = (env: CompanyEnv): Company => ({
  // The name has a default, which says nothing about a company as long as there is no address.
  name: env.SELLER_ADDRESS ? env.SELLER_NAME : null,
  address: env.SELLER_ADDRESS || null,
  email: env.CONTACT_EMAIL ?? null,
  phone: env.CONTACT_PHONE ?? null,
  vatNumber: env.SELLER_VAT_NUMBER || null,
});
