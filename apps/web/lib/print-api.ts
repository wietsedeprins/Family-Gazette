import {
  type PrintOptions,
  printOptionsSchema,
  type PrintOrder,
  printOrderPageSchema,
  type ProductionGroup,
  type ProductionOrder,
  type ProductionPage,
  productionPageSchema,
} from '@fgos/contracts';
import { callAsUser, load } from './family-api';

const part = encodeURIComponent;

/** What was ordered of one edition, the newest first. */
export async function loadPrintOrders(familyId: string, editionId: string): Promise<PrintOrder[]> {
  const query = new URLSearchParams({ editionId, limit: '50' });
  return (await load(`/families/${part(familyId)}/print-orders?${query}`, printOrderPageSchema))
    .items;
}

export async function loadPrintOptions(editionId: string): Promise<PrintOptions['recipients']> {
  const found = await callAsUser(`/editions/${part(editionId)}/print-options`, printOptionsSchema);
  return found.ok ? found.data.recipients : [];
}

export function loadProduction(wanted: {
  group: ProductionGroup | undefined;
  provider: ProductionOrder['provider'] | undefined;
  cursor: string | undefined;
}): Promise<ProductionPage> {
  const query = new URLSearchParams({ limit: '25' });
  for (const [name, value] of Object.entries(wanted)) if (value) query.set(name, value);
  return load(`/admin/print-orders?${query}`, productionPageSchema);
}
