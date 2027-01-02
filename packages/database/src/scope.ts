import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

/** What one request is about: an account, or one family in it. Found by a guard, never sent. */
export interface Scope {
  tenantId: string;
  familyId?: string;
}

const take = (client: Prisma.TransactionClient, { tenantId, familyId }: Scope) =>
  client.$queryRaw`SELECT set_config('role', 'fgos_scoped', true),
    set_config('app.tenant_id', ${tenantId}, true),
    set_config('app.family_id', ${familyId ?? ''}, true)`;

/**
 * Runs every query of a request with a scope as `fgos_scoped`, for which PostgreSQL itself hides the
 * rows of other accounts and families. Without a scope nothing changes: that is for signing in, for
 * invitations, and for the worker.
 */
export function withScope(
  database: PrismaClient,
  currentScope: () => Scope | undefined,
): PrismaClient {
  const inTransaction = new AsyncLocalStorage<true>();
  const extended = database.$extends({
    query: {
      async $allOperations({ args, query }) {
        // A transaction took its scope when it began.
        const scope = inTransaction.getStore() ? undefined : currentScope();
        if (!scope) return query(args);
        const [, result] = await database.$transaction([take(database, scope), query(args)]);
        return result as unknown;
      },
    },
  });
  type Work = (tx: Prisma.TransactionClient) => Promise<unknown>;
  const transaction = (work: Work, options?: object) => {
    if (typeof work !== 'function') throw new Error('Give $transaction a function.');
    const scope = currentScope();
    return extended.$transaction(
      (tx) =>
        inTransaction.run(true, async () => {
          const client = tx as unknown as Prisma.TransactionClient;
          if (scope) await take(client, scope);
          return work(client);
        }),
      options,
    );
  };
  return new Proxy(extended as unknown as PrismaClient, {
    get: (target, name) =>
      name === '$transaction' ? transaction : (Reflect.get(target, name, target) as unknown),
  });
}
