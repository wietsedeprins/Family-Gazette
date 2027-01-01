import { layoutProposalSchema, translationMaxLength } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import {
  isValidLayout,
  type LayoutMessage,
  type LayoutProposal,
  sameLanguage,
  suggestLayoutByRules,
  type TranslationFailure,
} from '@fgos/domain';
import type { AiProvider, TranslationProvider } from '@fgos/integrations';
import { layoutPrompt } from './layout-prompt.js';
import { type CallLimits, callProviders, NotAllowed, ProvidersUnavailable } from './providers.js';

export interface AssistanceServices {
  database: PrismaClient;
  translators: readonly TranslationProvider[];
  assistants: readonly AiProvider[];
  limits: CallLimits;
}

const proposalsSchema = layoutProposalSchema.array().max(50);

/** Throws when another attempt may succeed. */
export async function translateMessage(services: AssistanceServices, id: string): Promise<void> {
  const { database, limits, translators } = services;
  const row = await database.messageTranslation.findUnique({
    where: { id },
    include: {
      messages: { select: { tenantId: true, body: true, sourceLocale: true, status: true } },
    },
  });
  if (row?.status !== 'queued') return;
  const { tenantId, body, sourceLocale, status } = row.messages;
  try {
    // What was taken back or deleted in the meantime does not leave any more.
    if (status !== 'submitted' || body === '') throw new NotAllowed('gone');
    const request = { text: body, sourceLocale, targetLocale: row.locale };
    const { value, provider } = await callProviders(database, limits, {
      tenantId,
      purpose: 'translation',
      resourceId: id,
      providers: translators,
      estimate: (translator: TranslationProvider) => translator.estimateCostMicros(request),
      run: (translator, signal) => translator.translate(request, { signal }),
      check: (answer) => {
        const text = typeof answer === 'string' ? answer.trim() : '';
        return text !== '' && text.length <= translationMaxLength ? text : undefined;
      },
    });
    const now = new Date();
    await database.messageTranslation.updateMany({
      where: { id, status: 'queued' },
      data: {
        status: 'ready',
        translatedBody: value,
        provider: provider.name,
        providerVersion: provider.version,
        // The message can have changed since it was asked for; this is the text that was sent.
        sourceBody: body,
        sourceLocale,
        completedAt: now,
        updatedAt: now,
      },
    });
  } catch (error) {
    if (!(error instanceof NotAllowed)) throw error;
    await failTranslation(services, id, error.failure);
  }
}

/** The row stays, so the person can see what happened and ask again. */
export async function failTranslation(
  { database }: AssistanceServices,
  id: string,
  failure: TranslationFailure = 'unavailable',
): Promise<void> {
  await database.messageTranslation.updateMany({
    where: { id, status: 'queued' },
    data: { status: 'failed', failure, updatedAt: new Date() },
  });
}

/** Always ends with suggestions: without a provider they come from the rules in `domain`. */
export async function suggestLayout(
  { database, limits, assistants }: AssistanceServices,
  id: string,
): Promise<void> {
  const run = await database.layoutRun.findUnique({ where: { id } });
  if (run?.status !== 'queued') return;
  const messages = await layoutMessages(database, run);
  if (messages.length !== run.messageIds.length) {
    await database.layoutRun.updateMany({
      where: { id, status: 'queued' },
      data: { status: 'failed', failure: 'gone' },
    });
    return;
  }

  let proposals: LayoutProposal[];
  let made: { provider: string; providerVersion: string; promptVersion: string | null };
  try {
    const request = { locale: run.locale, messages, prompt: layoutPrompt.text };
    const { value, provider } = await callProviders(database, limits, {
      tenantId: run.tenantId,
      purpose: 'layout',
      resourceId: id,
      promptVersion: layoutPrompt.version,
      providers: assistants,
      estimate: (assistant: AiProvider) => assistant.estimateCostMicros(request),
      run: (assistant, signal) => assistant.suggestLayout(request, { signal }),
      check: (answer) => {
        const { data } = proposalsSchema.safeParse(answer);
        return data && isValidLayout(data, messages) ? data : undefined;
      },
    });
    proposals = value;
    made = {
      provider: provider.name,
      providerVersion: provider.version,
      promptVersion: layoutPrompt.version,
    };
  } catch (error) {
    if (!(error instanceof NotAllowed || error instanceof ProvidersUnavailable)) throw error;
    proposals = suggestLayoutByRules(messages);
    made = { provider: 'rules', providerVersion: '1', promptVersion: null };
  }

  await database.$transaction(async (tx) => {
    const { count } = await tx.layoutRun.updateMany({
      where: { id, status: 'queued' },
      data: { status: 'ready', completedAt: new Date(), ...made },
    });
    if (count === 0) return;
    await tx.layoutSuggestion.createMany({
      data: proposals.map((proposal, sortOrder) => ({
        runId: id,
        kind: proposal.kind,
        sortOrder,
        proposal,
      })),
    });
  });
}

export async function failLayout({ database }: AssistanceServices, id: string): Promise<void> {
  await database.layoutRun.updateMany({
    where: { id, status: 'queued' },
    data: { status: 'failed', failure: 'unavailable' },
  });
}

/** The messages as the gazette would print them, in the order of the run. */
async function layoutMessages(
  database: PrismaClient,
  { familyId, locale, messageIds }: { familyId: string; locale: string; messageIds: string[] },
): Promise<LayoutMessage[]> {
  const rows = await database.message.findMany({
    where: { id: { in: messageIds }, familyId, status: 'submitted' },
    select: {
      id: true,
      body: true,
      sourceLocale: true,
      messageTranslations: {
        where: { locale, reviewStatus: 'approved' },
        orderBy: { version: 'desc' },
        select: { translatedBody: true, sourceBody: true, sourceLocale: true },
      },
      messageMedia: {
        where: { mediaAssets: { processingStatus: 'ready' } },
        orderBy: { sortOrder: 'asc' },
        select: { mediaAssets: { select: { id: true, width: true, height: true } } },
      },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return messageIds.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const approved = row.messageTranslations.find(
      (made) => made.sourceBody === row.body && made.sourceLocale === row.sourceLocale,
    );
    return [
      {
        id,
        text: sameLanguage(row.sourceLocale, locale)
          ? row.body
          : (approved?.translatedBody ?? null),
        photos: row.messageMedia.map(({ mediaAssets }) => ({
          id: mediaAssets.id,
          width: mediaAssets.width ?? 0,
          height: mediaAssets.height ?? 0,
        })),
      },
    ];
  });
}

const HOUR = 60 * 60 * 1_000;

/** Lets go of work that got lost between the database and the queue, so it can be asked again. */
export async function releaseLostWork(
  { database }: AssistanceServices,
  now = new Date(),
): Promise<void> {
  const before = new Date(now.getTime() - HOUR);
  const data = { status: 'failed', failure: 'unavailable' };
  await database.messageTranslation.updateMany({
    where: { status: 'queued', updatedAt: { lt: before } },
    data: { ...data, updatedAt: now },
  });
  await database.layoutRun.updateMany({
    where: { status: 'queued', createdAt: { lt: before } },
    data,
  });
}
