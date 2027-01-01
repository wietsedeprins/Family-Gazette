import type { PrismaClient } from '@fgos/database';
import type { TranslationFailure } from '@fgos/domain';
import type { ProviderResult } from '@fgos/integrations';

export interface CallLimits {
  timeoutMs: number;
  monthlyBudgetMicros: number;
  /** Tries per provider, and the pause before the second one. */
  attempts: number;
  pauseMs: number;
}

/** Another try changes nothing until someone changes a setting or asks again. */
export class NotAllowed extends Error {
  constructor(readonly failure: Exclude<TranslationFailure, 'unavailable'>) {
    super(failure);
    this.name = 'NotAllowed';
  }
}

/** Every provider failed. Later it may work. */
export class ProvidersUnavailable extends Error {
  override readonly name = 'ProvidersUnavailable';
}

interface Call<P, T> {
  tenantId: string;
  purpose: 'translation' | 'layout';
  resourceId: string;
  promptVersion?: string;
  providers: readonly P[];
  estimate(provider: P): number;
  run(provider: P, signal: AbortSignal): Promise<ProviderResult<unknown>>;
  /** Gives the usable answer, or undefined when it cannot be trusted. */
  check(value: unknown): T | undefined;
}

/**
 * Tries the providers in order. Right before content leaves, it looks again whether the account
 * allows that and whether the budget is enough. Each call is recorded without its content.
 */
export async function callProviders<P extends { name: string; version: string }, T>(
  database: PrismaClient,
  limits: CallLimits,
  call: Call<P, T>,
): Promise<{ value: T; provider: P }> {
  for (const provider of call.providers) {
    for (let attempt = 1; attempt <= limits.attempts; attempt += 1) {
      if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, limits.pauseMs));
      const costMicros = call.estimate(provider);
      const id = await reserve(database, limits, call, provider, costMicros);
      const finish = (outcome: string, cost = costMicros) =>
        database.providerCall.update({
          where: { id },
          data: { outcome, costMicros: Math.round(cost), finishedAt: new Date() },
        });
      const signal = AbortSignal.timeout(limits.timeoutMs);
      try {
        const answer = await Promise.race([call.run(provider, signal), aborted(signal)]);
        const value = call.check(answer.value);
        await finish(value === undefined ? 'invalid' : 'ok', answer.costMicros);
        if (value !== undefined) return { value, provider };
      } catch {
        // The reason can quote the content, so only the kind of failure is kept.
        await finish(signal.aborted ? 'timeout' : 'failed');
      }
    }
  }
  throw new ProvidersUnavailable();
}

/** For a provider that ignores the signal. */
function aborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true });
  });
}

function reserve<P extends { name: string; version: string }, T>(
  database: PrismaClient,
  { monthlyBudgetMicros }: CallLimits,
  { tenantId, purpose, resourceId, promptVersion }: Call<P, T>,
  provider: P,
  costMicros: number,
): Promise<string> {
  return database.$transaction(async (tx) => {
    // The lock makes two workers count after each other, so together they stay in the budget.
    const [tenant] = await tx.$queryRaw<{ external_ai_enabled: boolean }[]>`
      SELECT external_ai_enabled FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
    if (!tenant?.external_ai_enabled) throw new NotAllowed('disabled');
    const now = new Date();
    const { _sum } = await tx.providerCall.aggregate({
      where: {
        tenantId,
        startedAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) },
      },
      _sum: { costMicros: true },
    });
    if ((_sum.costMicros ?? 0) + costMicros > monthlyBudgetMicros) throw new NotAllowed('budget');
    const { id } = await tx.providerCall.create({
      data: {
        tenantId,
        purpose,
        resourceId,
        provider: provider.name,
        providerVersion: provider.version,
        promptVersion: promptVersion ?? null,
        costMicros: Math.ceil(costMicros),
      },
      select: { id: true },
    });
    return id;
  });
}
