import { AsyncLocalStorage } from 'node:async_hooks';
import type { Scope } from '@fgos/database';

interface RequestContext {
  correlationId: string;
  scope?: Scope | undefined;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Everything that a request starts can find the request again. */
export const runInRequest = (correlationId: string, work: () => void): void =>
  storage.run({ correlationId }, work);

export const currentCorrelationId = (): string | undefined => storage.getStore()?.correlationId;

export const currentScope = (): Scope | undefined => storage.getStore()?.scope;

/** A guard calls this once it knows that the caller belongs there. From then on the database itself
 * hides everything else. */
export function enterScope({ tenantId, familyId }: Scope): void {
  const context = storage.getStore();
  if (context) context.scope = { tenantId, ...(familyId && { familyId }) };
}
