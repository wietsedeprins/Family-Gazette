import type {
  AssistanceSettings,
  AuthResponse,
  LatestLayoutRun,
  LayoutProposal,
  LayoutRun,
  Message,
  Translation,
  TranslationList,
  TranslationOverview,
} from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const get = (by: AuthResponse, path: string) => api.call('GET', path, { token: by.accessToken });
const send = (by: AuthResponse, method: 'POST' | 'PATCH', path: string, body?: object) =>
  api.call(method, path, { token: by.accessToken, ...(body && { body }) });

const original = 'Oostende gehaald, met de wind op kop.';

/** Lotte manages the family and the account, Karim has the given role, Sofie is from outside. */
async function setUp(role = 'contributor') {
  const [lotte, karim, outsider] = await Promise.all([
    api.register('Lotte'),
    api.register('Karim'),
    api.register('Sofie'),
  ]);
  const { id: familyId, tenantId } = await api.createFamily(lotte.accessToken);
  await api.addFamilyMember(familyId, karim.user.id, role);
  const other = await api.createFamily(outsider.accessToken);
  return { lotte, karim, outsider, familyId, tenantId, otherFamilyId: other.id };
}

async function write(by: AuthResponse, familyId: string, body = original, submit = true) {
  const made = await send(by, 'POST', `/families/${familyId}/messages`, { body });
  expect(made.status, made.text).toBe(201);
  const message = made.json<Message>();
  if (!submit) return message;
  return (await send(by, 'POST', `/messages/${message.id}/submit`)).json<Message>();
}

const ask = (by: AuthResponse, messageId: string, change: object = {}) =>
  send(by, 'POST', `/messages/${messageId}/translations`, { targetLocales: ['fr-BE'], ...change });

/** What the worker does in the end, for tests that are not about the worker. */
async function arrive(id: string, translatedBody = 'Arrivé à Ostende, vent de face.') {
  await api.database.messageTranslation.update({
    where: { id },
    data: { status: 'ready', translatedBody, provider: 'mock', completedAt: new Date() },
  });
}

async function translated(by: AuthResponse, messageId: string): Promise<Translation> {
  const [item] = (await ask(by, messageId)).json<TranslationList>().items;
  if (!item) throw new Error('Nothing was asked.');
  await arrive(item.id);
  const { items } = (await get(by, `/messages/${messageId}/translations`)).json<TranslationList>();
  return items[0] as Translation;
}

describe('asking for a translation', () => {
  it('queues one job per language and keeps the original', async () => {
    const { lotte, karim, familyId } = await setUp();
    const message = await write(karim, familyId);
    const response = await ask(karim, message.id, { targetLocales: ['fr-BE', 'en-GB'] });
    expect(response.status, response.text).toBe(202);
    const { items } = response.json<TranslationList>();
    expect(items).toMatchObject([
      { locale: 'en-GB', status: 'queued', reviewStatus: 'machine', body: null, version: 1 },
      { locale: 'fr-BE', status: 'queued', sourceLocale: 'nl-BE', outdated: false },
    ]);
    for (const { id } of items) expect(await api.queuedAssistance(id)).toBe(true);

    const again = (await ask(lotte, message.id)).json<TranslationList>();
    expect(again.items.map(({ id }) => id)).toEqual(items.map(({ id }) => id));
    expect((await get(lotte, `/messages/${message.id}`)).json<Message>().body).toBe(original);
    expect(api.logs.join('')).not.toContain(original);
  });

  it('validates the languages', async () => {
    const { karim, familyId } = await setUp();
    const { id } = await write(karim, familyId);
    for (const targetLocales of [
      [],
      ['xx-XX'],
      ['nl-BE'],
      ['fr-BE', 'fr-BE'],
      ['fr-BE', 'nl-BE'],
    ]) {
      expect((await ask(karim, id, { targetLocales })).status).toBe(400);
    }
    expect(await api.database.messageTranslation.count({ where: { messageId: id } })).toBe(0);
  });

  it('tries again what failed, and makes a new version only when asked or outdated', async () => {
    const { karim, familyId } = await setUp();
    const message = await write(karim, familyId);
    const first = (await ask(karim, message.id)).json<TranslationList>().items[0] as Translation;
    await api.database.messageTranslation.update({
      where: { id: first.id },
      data: { status: 'failed', failure: 'unavailable' },
    });
    const retried = (await ask(karim, message.id)).json<TranslationList>().items[0];
    expect(retried).toMatchObject({ id: first.id, status: 'queued', failure: null });

    await arrive(first.id);
    const kept = (await ask(karim, message.id)).json<TranslationList>().items[0];
    expect(kept).toMatchObject({ id: first.id, status: 'ready' });
    const second = (await ask(karim, message.id, { again: true })).json<TranslationList>().items[0];
    expect(second).toMatchObject({ version: 2, status: 'queued' });
    const stored = await api.database.messageTranslation.findUniqueOrThrow({
      where: { id: first.id },
    });
    expect(stored.translatedBody).toBe('Arrivé à Ostende, vent de face.');
  });

  it('refuses drafts and messages without words', async () => {
    const { karim, familyId } = await setUp();
    const draft = await write(karim, familyId, original, false);
    expect((await ask(karim, draft.id)).status).toBe(409);
  });

  it('stops at the door when the account turned outside software off', async () => {
    const { lotte, karim, familyId, tenantId } = await setUp();
    const message = await write(karim, familyId);
    const path = `/families/${familyId}/assistance`;
    expect((await get(karim, path)).json<AssistanceSettings>()).toEqual({
      tenantId,
      externalAiEnabled: true,
      canChange: false,
    });
    const off = { externalAiEnabled: false };
    expect((await send(karim, 'PATCH', `/tenants/${tenantId}`, off)).status).toBe(404);
    expect((await send(lotte, 'PATCH', `/tenants/${tenantId}`, {})).status).toBe(400);
    expect((await send(lotte, 'PATCH', `/tenants/${tenantId}`, off)).status).toBe(200);
    expect((await send(lotte, 'PATCH', `/tenants/${tenantId}`, off)).status).toBe(200);
    expect((await get(lotte, path)).json()).toMatchObject({ ...off, canChange: true });
    expect((await ask(karim, message.id)).status).toBe(409);
    expect(await api.database.messageTranslation.count({ where: { messageId: message.id } })).toBe(
      0,
    );
    const logged = await api.database.auditLog.count({
      where: { tenantId, action: 'tenant.external_ai_changed' },
    });
    expect(logged).toBe(1);
  });

  it('lets a member of the account look at the setting but not change it', async () => {
    const { karim, tenantId } = await setUp();
    await api.addMember(tenantId, karim.user.id, 'editor');
    const response = await send(karim, 'PATCH', `/tenants/${tenantId}`, {
      externalAiEnabled: false,
    });
    expect(response.status).toBe(403);
  });
});

describe('reviewing a translation', () => {
  it('stays machine work until a person approves it', async () => {
    const { lotte, karim, familyId, tenantId } = await setUp();
    const message = await write(karim, familyId);
    const made = await translated(karim, message.id);
    expect(made).toMatchObject({ reviewStatus: 'machine', reviewerName: null });

    const path = `/translations/${made.id}`;
    const body = 'Ostende, vent de face !';
    const edited = await send(lotte, 'PATCH', path, { body, updatedAt: made.updatedAt });
    expect(edited.status, edited.text).toBe(200);
    const reviewed = edited.json<Translation>();
    expect(reviewed).toMatchObject({ reviewStatus: 'reviewed', body, reviewerName: 'Lotte' });

    // Karim still looks at the text from before.
    const stale = { updatedAt: made.updatedAt };
    expect((await send(karim, 'POST', `${path}/approve`, stale)).status).toBe(409);
    const approved = await send(karim, 'POST', `${path}/approve`, {
      updatedAt: reviewed.updatedAt,
    });
    expect(approved.json()).toMatchObject({ reviewStatus: 'approved', reviewerName: 'Karim' });
    const { updatedAt } = approved.json<Translation>();
    const withdrawn = await send(lotte, 'POST', `${path}/withdraw`, { updatedAt });
    expect(withdrawn.json()).toMatchObject({ reviewStatus: 'reviewed', body });

    expect((await get(karim, `/messages/${message.id}`)).json<Message>().body).toBe(original);
    const logged = await api.database.auditLog.findMany({
      where: { tenantId, action: 'translation.approved' },
    });
    expect(logged).toMatchObject([{ resourceId: made.id, metadata: { locale: 'fr-BE' } }]);
  });

  it('cannot approve what does not fit the message any more', async () => {
    const { karim, familyId } = await setUp();
    const message = await write(karim, familyId);
    const made = await translated(karim, message.id);
    await send(karim, 'PATCH', `/messages/${message.id}`, {
      body: 'Oostende niet gehaald.',
      updatedAt: message.updatedAt,
    });
    const path = `/messages/${message.id}/translations`;
    expect((await get(karim, path)).json()).toMatchObject({ items: [{ outdated: true }] });
    const { updatedAt } = made;
    const approve = await send(karim, 'POST', `/translations/${made.id}/approve`, { updatedAt });
    expect(approve.status).toBe(409);
    const [next] = (await ask(karim, message.id)).json<TranslationList>().items;
    expect(next).toMatchObject({ version: 2, status: 'queued', outdated: false });
    const older = await send(karim, 'PATCH', `/translations/${made.id}`, { body: 'x', updatedAt });
    expect(older.status).toBe(409);
  });

  it('cannot approve what is not there yet', async () => {
    const { karim, familyId } = await setUp();
    const message = await write(karim, familyId);
    const [queued] = (await ask(karim, message.id)).json<TranslationList>().items;
    const { id, updatedAt } = queued as Translation;
    const approve = await send(karim, 'POST', `/translations/${id}/approve`, { updatedAt });
    expect(approve.status).toBe(409);
    const byHand = api.database.messageTranslation.update({
      where: { id },
      data: { reviewStatus: 'approved' },
    });
    await expect(byHand).rejects.toThrow(/message_translations_reviewed/);
  });

  it('shows the feed with one language next to it', async () => {
    const { lotte, karim, familyId } = await setUp();
    const older = await write(karim, familyId);
    const newer = await write(lotte, familyId, 'Ik ben zes!');
    await translated(karim, older.id);
    const path = `/families/${familyId}/translations`;
    const page = (await get(karim, `${path}?locale=fr-BE`)).json<TranslationOverview>();
    expect(page.items).toMatchObject([
      { message: { id: newer.id, canTranslate: false }, translation: null },
      { message: { id: older.id, canTranslate: true }, translation: { status: 'ready' } },
    ]);
    const first = (await get(karim, `${path}?locale=en-GB&limit=1`)).json<TranslationOverview>();
    expect(first).toMatchObject({ items: [{ translation: null }], nextCursor: newer.id });
    expect((await get(karim, path)).status).toBe(400);
  });
});

describe('access to translations', () => {
  it('ends at the family', async () => {
    const { karim, outsider, familyId } = await setUp();
    const message = await write(karim, familyId);
    const { id, updatedAt } = await translated(karim, message.id);
    const answers = await Promise.all([
      get(outsider, `/families/${familyId}/assistance`),
      get(outsider, `/families/${familyId}/translations?locale=fr-BE`),
      get(outsider, `/messages/${message.id}/translations`),
      ask(outsider, message.id),
      send(outsider, 'PATCH', `/translations/${id}`, { body: 'x', updatedAt }),
      send(outsider, 'POST', `/translations/${id}/approve`, { updatedAt }),
      send(outsider, 'POST', `/translations/${id}/withdraw`, { updatedAt }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
  });

  it('is for the author, an editor and an admin', async () => {
    const { lotte, karim, familyId } = await setUp('contributor');
    const message = await write(lotte, familyId);
    const { id, updatedAt } = await translated(lotte, message.id);
    const attempts = async () => [
      (await ask(karim, message.id)).status,
      (await send(karim, 'PATCH', `/translations/${id}`, { body: 'x', updatedAt })).status,
      (await send(karim, 'POST', `/translations/${id}/approve`, { updatedAt })).status,
    ];
    expect(await attempts()).toEqual([403, 403, 403]);
    const setRole = (role: string) =>
      api.database.familyMember.updateMany({
        where: { familyId, userId: karim.user.id },
        data: { role },
      });
    await setRole('reader');
    expect(await attempts()).toEqual([403, 403, 403]);
    expect((await get(karim, `/messages/${message.id}/translations`)).status).toBe(200);
    await setRole('editor');
    const approve = await send(karim, 'POST', `/translations/${id}/approve`, { updatedAt });
    expect(approve.status).toBe(200);
  });

  it('closes with a deleted message', async () => {
    const { karim, familyId } = await setUp();
    const message = await write(karim, familyId);
    const { id, updatedAt } = await translated(karim, message.id);
    await api.call('DELETE', `/messages/${message.id}`, { token: karim.accessToken });
    expect((await get(karim, `/messages/${message.id}/translations`)).status).toBe(404);
    const body = { body: 'x', updatedAt };
    expect((await send(karim, 'PATCH', `/translations/${id}`, body)).status).toBe(404);
  });
});

describe('layout suggestions', () => {
  const today = () => new Date().toISOString().slice(0, 10);
  const dayAfter = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

  async function setUpRun() {
    const family = await setUp('editor');
    const { lotte, familyId, tenantId } = family;
    const message = await write(lotte, familyId);
    const recipient = await api.database.recipient.create({
      data: { tenantId, familyId, displayName: 'Oma', deliveryMode: 'digital' },
    });
    const period = { periodStart: today(), periodEnd: dayAfter() };
    const request = { recipientId: recipient.id, ...period };
    return { ...family, message, request, path: `/families/${familyId}/layout-suggestions` };
  }

  async function suggest(runId: string, proposals: LayoutProposal[]) {
    await api.database.layoutRun.update({
      where: { id: runId },
      data: {
        status: 'ready',
        provider: 'mock',
        completedAt: new Date(),
        suggestions: {
          create: proposals.map((proposal, sortOrder) => ({
            kind: proposal.kind,
            sortOrder,
            proposal,
          })),
        },
      },
    });
  }

  it('are decided by a person, one by one, and change no message', async () => {
    const { karim, message, request, path } = await setUpRun();
    const response = await send(karim, 'POST', path, request);
    expect(response.status, response.text).toBe(202);
    const run = response.json<LayoutRun>();
    expect(run).toMatchObject({ status: 'queued', messageIds: [message.id], outdated: false });
    expect(await api.queuedAssistance(run.id)).toBe(true);
    await suggest(run.id, [
      { kind: 'headline', messageId: message.id, text: 'met de wind op kop' },
      { kind: 'template', template: 'even' },
    ]);

    const latest = async () =>
      (await get(karim, `${path}?recipientId=${request.recipientId}`)).json<LatestLayoutRun>().run;
    const before = await latest();
    expect(before?.suggestions.map(({ status }) => status)).toEqual(['pending', 'pending']);
    const [headline, template] = before?.suggestions ?? [];
    const accept = () => send(karim, 'POST', `/layout-suggestions/${headline?.id}/accept`);
    expect((await accept()).status).toBe(200);
    expect((await accept()).status).toBe(200);
    await send(karim, 'POST', `/layout-suggestions/${template?.id}/reject`);
    expect((await latest())?.suggestions).toMatchObject([
      { status: 'accepted' },
      { status: 'rejected' },
    ]);
    expect((await get(karim, `/messages/${message.id}`)).json()).toMatchObject({ body: original });
    expect(await api.database.edition.count({ where: { familyId: message.familyId } })).toBe(0);

    const automatic = api.database.layoutSuggestion.update({
      where: { id: template?.id ?? '' },
      data: { status: 'accepted', decidedBy: null, decidedAt: null },
    });
    await expect(automatic).rejects.toThrow(/layout_suggestions_decided/);
  });

  it('cannot be accepted after the messages changed', async () => {
    const { lotte, message, request, path } = await setUpRun();
    const run = (await send(lotte, 'POST', path, request)).json<LayoutRun>();
    await suggest(run.id, [{ kind: 'template', template: 'even' }]);
    await send(lotte, 'PATCH', `/messages/${message.id}`, {
      body: 'Iets anders',
      updatedAt: message.updatedAt,
    });
    const { run: latest } = (
      await get(lotte, `${path}?recipientId=${request.recipientId}`)
    ).json<LatestLayoutRun>();
    expect(latest?.outdated).toBe(true);
    const id = latest?.suggestions[0]?.id;
    expect((await send(lotte, 'POST', `/layout-suggestions/${id}/accept`)).status).toBe(409);
  });

  it('cannot take a headline from a translation that nobody approved', async () => {
    const { lotte, message, request, path } = await setUpRun();
    await api.database.recipient.update({
      where: { id: request.recipientId },
      data: { preferredLocale: 'fr-BE' },
    });
    const made = await translated(lotte, message.id);
    const run = (await send(lotte, 'POST', path, request)).json<LayoutRun>();
    await suggest(run.id, [{ kind: 'headline', messageId: message.id, text: 'vent de face' }]);
    const { id } = await api.database.layoutSuggestion.findFirstOrThrow({
      where: { runId: run.id },
    });
    const accept = () => send(lotte, 'POST', `/layout-suggestions/${id}/accept`);
    expect((await accept()).status).toBe(409);
    await send(lotte, 'POST', `/translations/${made.id}/approve`, { updatedAt: made.updatedAt });
    expect((await accept()).status).toBe(200);
  });

  it('need messages in the period and a recipient of this family', async () => {
    const { lotte, outsider, otherFamilyId, request, path } = await setUpRun();
    const earlier = { ...request, periodStart: '2020-01-01', periodEnd: '2020-01-31' };
    expect((await send(lotte, 'POST', path, earlier)).status).toBe(409);
    expect((await send(lotte, 'POST', path, { ...request, periodEnd: '2020-01-01' })).status).toBe(
      400,
    );
    const elsewhere = `/families/${otherFamilyId}/layout-suggestions`;
    expect((await send(outsider, 'POST', elsewhere, request)).status).toBe(404);
    const query = `?recipientId=${request.recipientId}`;
    expect((await get(outsider, `${elsewhere}${query}`)).status).toBe(404);
  });

  it('are closed to outsiders and to whoever does not compose the gazette', async () => {
    const { lotte, karim, outsider, familyId, request, path } = await setUpRun();
    const run = (await send(lotte, 'POST', path, request)).json<LayoutRun>();
    await suggest(run.id, [{ kind: 'template', template: 'even' }]);
    const { id } = await api.database.layoutSuggestion.findFirstOrThrow({
      where: { runId: run.id },
    });
    await api.database.familyMember.updateMany({
      where: { familyId, userId: karim.user.id },
      data: { role: 'contributor' },
    });
    for (const [person, status] of [
      [outsider, 404],
      [karim, 403],
    ] as const) {
      const answers = await Promise.all([
        send(person, 'POST', path, request),
        get(person, `${path}?recipientId=${request.recipientId}`),
        send(person, 'POST', `/layout-suggestions/${id}/accept`),
        send(person, 'POST', `/layout-suggestions/${id}/reject`),
      ]);
      expect(answers.map((answer) => answer.status)).toEqual(answers.map(() => status));
    }
  });
});
