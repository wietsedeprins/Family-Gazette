import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadWorkerEnv } from '@fgos/config';
import { createDatabase, type PrismaClient } from '@fgos/database';
import { type AssistanceJob, TRANSLATE } from '@fgos/domain';
import {
  type AiProvider,
  MockAiProvider,
  MockTranslationProvider,
  type TranslationProvider,
} from '@fgos/integrations';
import { Queue } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type AssistanceServices,
  releaseLostWork,
  suggestLayout,
  translateMessage,
} from '../src/assistance.js';
import { createAssistanceWorker } from '../src/assistance-queue.js';
import { ProvidersUnavailable } from '../src/providers.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');

const env = loadWorkerEnv();
const body = 'Oostende gehaald, met de wind op kop.';
const limits = { timeoutMs: 200, monthlyBudgetMicros: 1_000, attempts: 2, pauseMs: 1 };

let database: PrismaClient;
let userId: string;
let tenantId: string;
let familyId: string;

beforeAll(async () => {
  database = createDatabase(env.DATABASE_URL);
  const user = await database.user.create({
    data: { email: `${randomUUID()}@voorbeeld.be`, displayName: 'Lotte' },
  });
  userId = user.id;
});
beforeEach(async () => {
  const tenant = await database.tenant.create({
    data: { name: 'Test', slug: randomUUID(), tenantType: 'consumer' },
  });
  tenantId = tenant.id;
  const family = await database.family.create({
    data: { tenantId, name: 'Test', slug: 'test', createdBy: userId },
  });
  familyId = family.id;
});
afterAll(async () => {
  await database.tenant.deleteMany({ where: { families: { some: { createdBy: userId } } } });
  await database.user.delete({ where: { id: userId } });
  await database.$disconnect();
});

/** A provider that answers like this, and remembers how often it was called. */
function translator(
  translate: TranslationProvider['translate'],
  name = 'extern',
  cost = 10,
): TranslationProvider & { translate: ReturnType<typeof vi.fn> } {
  return { name, version: '7', estimateCostMicros: () => cost, translate: vi.fn(translate) };
}
const broken = () =>
  translator(async () => {
    throw new Error(`no luck with ${body}`);
  }, 'kapot');

const services = (change: Partial<AssistanceServices> = {}): AssistanceServices => ({
  database,
  translators: [new MockTranslationProvider()],
  assistants: [new MockAiProvider()],
  limits,
  ...change,
});

const write = (change: object = {}) =>
  database.message.create({
    data: {
      tenantId,
      familyId,
      authorId: userId,
      body,
      status: 'submitted',
      submittedAt: new Date(),
      ...change,
    },
  });

async function queued(change: object = {}) {
  const message = await write(change);
  const { id } = await database.messageTranslation.create({
    data: {
      messageId: message.id,
      locale: 'fr-BE',
      version: 1,
      sourceLocale: message.sourceLocale,
      sourceBody: message.body,
      requestedBy: userId,
    },
  });
  return { id, messageId: message.id };
}

const stored = (id: string) => database.messageTranslation.findUniqueOrThrow({ where: { id } });
const calls = () =>
  database.providerCall.findMany({ where: { tenantId }, orderBy: { startedAt: 'asc' } });

describe('translating', () => {
  it('stores where it came from and leaves the original alone', async () => {
    const { id, messageId } = await queued();
    await translateMessage(services(), id);
    expect(await stored(id)).toMatchObject({
      status: 'ready',
      translatedBody: `[fr-BE] ${body}`,
      provider: 'mock',
      providerVersion: '1',
      reviewStatus: 'machine',
      reviewedBy: null,
    });
    const message = await database.message.findUniqueOrThrow({ where: { id: messageId } });
    expect(message).toMatchObject({ body, sourceLocale: 'nl-BE' });
    expect(await calls()).toMatchObject([{ purpose: 'translation', outcome: 'ok' }]);
  });

  it('does nothing twice', async () => {
    const { id } = await queued();
    const provider = translator(async () => ({ value: 'Salut', costMicros: 4 }));
    await translateMessage(services({ translators: [provider] }), id);
    await translateMessage(services({ translators: [provider] }), id);
    expect(provider.translate).toHaveBeenCalledTimes(1);
    expect(await calls()).toMatchObject([{ costMicros: 4 }]);
  });

  it('goes on to the next provider after a retry', async () => {
    const { id } = await queued();
    const first = broken();
    await translateMessage(services({ translators: [first, new MockTranslationProvider()] }), id);
    expect(first.translate).toHaveBeenCalledTimes(2);
    expect(await stored(id)).toMatchObject({ status: 'ready', provider: 'mock' });
    expect((await calls()).map(({ outcome }) => outcome)).toEqual(['failed', 'failed', 'ok']);
  });

  it('stops a provider that takes too long, and refuses an empty answer', async () => {
    const { id } = await queued();
    const slow = translator(() => new Promise(() => undefined), 'traag');
    const empty = translator(async () => ({ value: ' ', costMicros: 1 }), 'leeg');
    const attempt = translateMessage(
      services({ translators: [slow, empty], limits: { ...limits, attempts: 1, timeoutMs: 20 } }),
      id,
    );
    await expect(attempt).rejects.toThrow(ProvidersUnavailable);
    expect((await calls()).map(({ outcome }) => outcome)).toEqual(['timeout', 'invalid']);
    expect(await stored(id)).toMatchObject({ status: 'queued', translatedBody: null });
  });

  it('calls nobody when the account turned it off', async () => {
    const { id } = await queued();
    await database.tenant.update({ where: { id: tenantId }, data: { externalAiEnabled: false } });
    const provider = translator(async () => ({ value: 'Salut', costMicros: 0 }));
    await translateMessage(services({ translators: [provider] }), id);
    expect(provider.translate).not.toHaveBeenCalled();
    expect(await stored(id)).toMatchObject({ status: 'failed', failure: 'disabled' });
    expect(await calls()).toEqual([]);
  });

  it('stays inside the budget of the month', async () => {
    const provider = translator(async () => ({ value: 'Salut', costMicros: 700 }), 'duur', 700);
    const [first, second] = [await queued(), await queued()];
    await translateMessage(services({ translators: [provider] }), first.id);
    await translateMessage(services({ translators: [provider] }), second.id);
    expect(provider.translate).toHaveBeenCalledTimes(1);
    expect(await stored(second.id)).toMatchObject({ status: 'failed', failure: 'budget' });
  });

  it('sends nothing that was taken back in the meantime', async () => {
    const { id } = await queued({ status: 'archived' });
    const provider = translator(async () => ({ value: 'Salut', costMicros: 0 }));
    await translateMessage(services({ translators: [provider] }), id);
    expect(provider.translate).not.toHaveBeenCalled();
    expect(await stored(id)).toMatchObject({ status: 'failed', failure: 'gone' });
  });

  it('ends as failed after the last attempt, ready to be asked again', async () => {
    const { id } = await queued();
    const name = `test-${randomUUID()}`;
    const queue = new Queue<AssistanceJob>(name, { connection: { url: env.REDIS_URL } });
    const worker = createAssistanceWorker(
      env.REDIS_URL,
      services({ translators: [broken()] }),
      name,
    );
    worker.on('error', () => undefined);
    try {
      await queue.add(TRANSLATE, { id }, { attempts: 2, backoff: 1 });
      await vi.waitFor(
        async () =>
          expect(await stored(id)).toMatchObject({ status: 'failed', failure: 'unavailable' }),
        { timeout: 5_000 },
      );
      expect(await calls()).toHaveLength(4);

      await database.messageTranslation.update({
        where: { id },
        data: { status: 'queued', failure: null },
      });
      await translateMessage(services(), id);
      expect(await stored(id)).toMatchObject({ status: 'ready' });
    } finally {
      await worker.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });

  it('lets go of work that got lost', async () => {
    const { id } = await queued();
    await releaseLostWork(services());
    expect(await stored(id)).toMatchObject({ status: 'queued' });
    await releaseLostWork(services(), new Date(Date.now() + 2 * 60 * 60 * 1_000));
    expect(await stored(id)).toMatchObject({ status: 'failed', failure: 'unavailable' });
  });
});

describe('suggesting a layout', () => {
  async function queuedRun(locale = 'nl-BE') {
    const messages = [await write(), await write({ body: 'Ik ben zes!' })];
    const recipient = await database.recipient.create({
      data: { tenantId, familyId, displayName: 'Oma', preferredLocale: locale },
    });
    const day = new Date('2027-01-01');
    const { id } = await database.layoutRun.create({
      data: {
        tenantId,
        familyId,
        recipientId: recipient.id,
        periodStart: day,
        periodEnd: day,
        locale,
        messageIds: messages.map((message) => message.id),
        requestedBy: userId,
      },
    });
    return { id, messages };
  }
  const run = (id: string) =>
    database.layoutRun.findUniqueOrThrow({ where: { id }, include: { suggestions: true } });
  const assistant = (suggest: AiProvider['suggestLayout']) => ({
    name: 'extern',
    version: '7',
    estimateCostMicros: () => 1,
    suggestLayout: vi.fn(suggest),
  });

  it('leaves every suggestion for a person, with the version of the prompt', async () => {
    const { id } = await queuedRun();
    await suggestLayout(services(), id);
    const result = await run(id);
    expect(result).toMatchObject({ status: 'ready', provider: 'mock', promptVersion: 'layout-1' });
    expect(result.suggestions.length).toBeGreaterThan(0);
    for (const { status, decidedBy } of result.suggestions) {
      expect({ status, decidedBy }).toEqual({ status: 'pending', decidedBy: null });
    }
  });

  it('throws away an answer with invented words and falls back on the rules', async () => {
    const { id, messages } = await queuedRun();
    const invented = assistant(async () => ({
      value: [{ kind: 'headline', messageId: messages[0]?.id, text: 'Karim wint de koers' }],
      costMicros: 1,
    }));
    await suggestLayout(services({ assistants: [invented] }), id);
    const result = await run(id);
    expect(result).toMatchObject({ status: 'ready', provider: 'rules', promptVersion: null });
    expect(JSON.stringify(result.suggestions)).not.toContain('Karim wint');
    expect((await calls()).map(({ outcome }) => outcome)).toEqual(['invalid', 'invalid']);
  });

  it('works without outside software when the account turned it off', async () => {
    const { id } = await queuedRun();
    await database.tenant.update({ where: { id: tenantId }, data: { externalAiEnabled: false } });
    const provider = assistant(async () => ({ value: [], costMicros: 0 }));
    await suggestLayout(services({ assistants: [provider] }), id);
    expect(provider.suggestLayout).not.toHaveBeenCalled();
    expect(await run(id)).toMatchObject({ status: 'ready', provider: 'rules' });
  });

  it('only quotes a translation that a person approved', async () => {
    const { id, messages } = await queuedRun('fr-BE');
    const made = {
      messageId: messages[1]?.id ?? '',
      locale: 'fr-BE',
      sourceLocale: 'nl-BE',
      sourceBody: 'Ik ben zes!',
      requestedBy: userId,
      status: 'ready',
      provider: 'mock',
      completedAt: new Date(),
    };
    await database.messageTranslation.create({
      data: {
        ...made,
        version: 1,
        translatedBody: 'J’ai six ans !',
        reviewStatus: 'approved',
        reviewedBy: userId,
        reviewedAt: new Date(),
      },
    });
    await database.messageTranslation.create({
      data: { ...made, version: 2, translatedBody: 'Machinewerk' },
    });
    await suggestLayout(services(), id);
    const headline = (await run(id)).suggestions.find(({ kind }) => kind === 'headline');
    expect(headline?.proposal).toMatchObject({ text: 'J’ai six ans !' });
  });
});
