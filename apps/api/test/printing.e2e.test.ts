import { randomUUID } from 'node:crypto';
import type {
  AuthResponse,
  DigitalEdition,
  EditionDetail,
  PrintOptions,
  PrintOrder,
  PrintOrderPage,
  PrintPackage,
  ProductionOrder,
  ProductionPage,
} from '@fgos/contracts';
import { signPrintEvent } from '@fgos/integrations';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { printSecret, TestApi } from './support.js';

let api: TestApi;
let operator: AuthResponse;
beforeAll(async () => {
  api = await TestApi.start();
  operator = await worker('editor');
});
const editionIds: string[] = [];
afterAll(async () => {
  // The worker looks at the orders of everybody, also those that a test leaves behind.
  await api.database.printOrder.deleteMany({ where: { editionId: { in: editionIds } } });
  await api.close();
});

/** Someone with this role in the company itself. */
async function worker(role: string) {
  const person = await api.register('Nora');
  const { id } = await api.database.tenant.create({
    data: { name: 'Family Gazette', slug: randomUUID(), tenantType: 'platform' },
  });
  await api.addMember(id, person.user.id, role);
  return person;
}

const get = (by: AuthResponse, path: string) => api.call('GET', path, { token: by.accessToken });
const send = (by: AuthResponse, method: 'POST' | 'PATCH', path: string, body?: object) =>
  api.call(method, path, { token: by.accessToken, ...(body && { body }) });

const home = { addressLine1: 'Lindestraat 12', postalCode: '9000', city: 'Gent' };

/** A family with a gazette for Oma that is ready to print. Karim has the given role. */
async function setUp(role = 'editor') {
  const [lotte, karim, sofie] = await Promise.all([
    api.register('Lotte'),
    api.register('Karim'),
    api.register('Sofie'),
  ]);
  const { id: familyId, tenantId } = await api.createFamily(lotte.accessToken);
  await api.addFamilyMember(familyId, karim.user.id, role);
  const other = await api.createFamily(sofie.accessToken);
  const [oma, opa, rosa] = await Promise.all(
    [
      { displayName: 'Oma', postalName: 'Jeanne Peeters', ...home },
      { displayName: 'Opa', ...home, city: 'Liège', postalCode: '4000' },
      { displayName: 'Tante Rosa' },
    ].map((data) => api.database.recipient.create({ data: { ...data, tenantId, familyId } })),
  );
  if (!oma || !opa || !rosa) throw new Error('No recipients');
  const message = {
    id: randomUUID(),
    authorName: 'Karim',
    messageType: 'family_update',
    date: '2027-01-14',
    text: 'De tulpen zijn er weer.',
    textLocale: 'nl-BE',
    original: null,
    photos: [],
  };
  const { id: editionId } = await api.database.edition.create({
    data: {
      tenantId,
      familyId,
      recipientId: oma.id,
      publicationType: 'gazette',
      periodStart: new Date('2027-01-01'),
      periodEnd: new Date('2027-01-31'),
      status: 'rendered',
      approvedAt: new Date(),
      approvedBy: lotte.user.id,
      composedAt: new Date(),
      layoutSnapshot: {},
      createdBy: lotte.user.id,
      contentSnapshot: {
        schema: 1,
        publicationType: 'gazette',
        title: null,
        locale: 'nl-BE',
        periodStart: '2027-01-01',
        periodEnd: '2027-01-31',
        familyName: 'Familie Peeters',
        recipientName: 'Oma',
        grouping: 'month',
        messages: [message],
        choices: { template: 'even', pages: null, headline: null, crops: [] },
      },
    },
  });
  editionIds.push(editionId);
  await api.database.generatedDocument.createMany({
    data: ['preview', 'digital_pdf', 'print_pdf'].map((documentType) => ({
      editionId,
      documentType,
      storageKey: `editions/${editionId}/${documentType}-1.pdf`,
      checksumSha256: 'a'.repeat(64),
      pageCount: 2,
      fileSizeBytes: 1_000,
      validationReport: {},
    })),
  });
  return {
    lotte,
    karim,
    sofie,
    familyId,
    tenantId,
    otherFamilyId: other.id,
    oma,
    opa,
    rosa,
    editionId,
  };
}

const order = (
  by: AuthResponse,
  editionId: string,
  body: object = {},
  key: string = randomUUID(),
) =>
  api.call('POST', `/editions/${editionId}/print-orders`, {
    token: by.accessToken,
    body,
    headers: { 'idempotency-key': key },
  });

async function ordered(change: object = {}) {
  const family = await setUp();
  const response = await order(family.karim, family.editionId);
  expect(response.status, response.text).toBe(201);
  const made = response.json<PrintOrder>();
  // The tests of the worker run at the same time, and ask how far every order is that is due.
  const data = { checkedAt: new Date('2100-01-01'), ...change };
  await api.database.printOrder.update({ where: { id: made.id }, data });
  return { ...family, id: made.id, made };
}
const inHouse = { provider: 'in_house', productionMode: 'in_house' };

const statusOf = async (editionId: string) =>
  (await api.database.edition.findUniqueOrThrow({ where: { id: editionId } })).status;
const stored = (id: string) => api.database.printOrder.findUniqueOrThrow({ where: { id } });
const auditOf = async (resourceId: string) =>
  (
    await api.database.auditLog.findMany({ where: { resourceId }, orderBy: { createdAt: 'asc' } })
  ).map(({ action }) => action);

it('prints as many copies in a month as the plan of the family has', async () => {
  const { karim, familyId, editionId, opa } = await setUp();
  const change = (planCode: string) =>
    api.database.subscription.updateMany({ where: { familyId }, data: { planCode } });
  await change('digitaal');
  const none = await order(karim, editionId);
  expect(none.status).toBe(402);
  expect(none.text).toContain('without gazettes on paper');
  await change('op-papier');
  expect((await order(karim, editionId, { copies: 2 })).status).toBe(402);
  const first = await order(karim, editionId);
  expect(first.status).toBe(201);
  expect((await order(karim, editionId, { recipientId: opa.id })).status).toBe(402);
  // An order that was called off did not use any paper.
  await send(karim, 'POST', `/print-orders/${first.json<PrintOrder>().id}/cancel`);
  expect((await order(karim, editionId, { recipientId: opa.id })).status).toBe(201);
});

describe('reading the digital edition', () => {
  it('gives the words of the pages to the family and to nobody else', async () => {
    const { karim, sofie, editionId } = await setUp('reader');
    const digital = (await get(karim, `/editions/${editionId}/digital`)).json<DigitalEdition>();
    expect(digital.pages).toHaveLength(2);
    expect(digital.articles).toMatchObject([
      { authorName: 'Karim', text: 'De tulpen zijn er weer.', locale: 'nl-BE' },
    ]);
    const outsider = await get(sofie, `/editions/${editionId}/digital`);
    expect(outsider.status).toBe(404);
    expect(outsider.text).not.toContain('tulpen');
    expect((await api.call('GET', `/editions/${editionId}/digital`)).status).toBe(401);
  });
});

describe('ordering', () => {
  it('sends a copy to the recipient and hands it to the worker', async () => {
    const { karim, lotte, oma, editionId, familyId } = await setUp();
    const response = await order(karim, editionId, { copies: 2 });
    expect(response.status, response.text).toBe(201);
    const made = response.json<PrintOrder>();
    expect(made).toMatchObject({
      editionId,
      recipient: { id: oma.id, displayName: 'Oma' },
      copies: 2,
      status: 'queued',
      address: { name: 'Jeanne Peeters', line1: 'Lindestraat 12', city: 'Gent' },
      tracking: null,
      notify: true,
      canCancel: true,
    });
    expect(made.number).toBeGreaterThan(1000);
    expect(await api.queuedPrint('submit', `${made.id}-1`)).toBe(true);
    expect(await statusOf(editionId)).toBe('queued_for_print');
    expect(await auditOf(made.id)).toEqual(['print_order.created']);

    // Lotte sees it too, and gets no mail about it.
    const { items } = (
      await get(lotte, `/families/${familyId}/print-orders?editionId=${editionId}`)
    ).json<PrintOrderPage>();
    expect(items).toMatchObject([{ id: made.id, notify: null }]);
  });

  it('gives one order for one key, also when asked at the same moment', async () => {
    const { karim, lotte, oma, opa, editionId } = await setUp();
    const key = randomUUID();
    const answers = await Promise.all([1, 2, 3, 4].map(() => order(karim, editionId, {}, key)));
    expect(answers.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
    expect(new Set(answers.map((answer) => answer.json<PrintOrder>().id)).size).toBe(1);
    expect((await order(karim, editionId, { copies: 3 }, key)).status).toBe(409);
    expect((await order(karim, editionId, { recipientId: opa.id }, key)).status).toBe(409);

    // Another key for the same gazette and the same person is a second relative with the same idea.
    expect((await order(lotte, editionId, { recipientId: oma.id })).status).toBe(409);
    expect((await order(lotte, editionId, { recipientId: opa.id })).status).toBe(201);
    expect(await api.database.printOrder.count({ where: { editionId } })).toBe(2);
  });

  it('needs a key, an address and an edition that is ready', async () => {
    const { karim, rosa, editionId } = await setUp();
    const path = `/editions/${editionId}/print-orders`;
    const without = await send(karim, 'POST', path, {});
    expect(without.status).toBe(400);
    expect(without.text).toContain('Idempotency-Key');
    expect((await order(karim, editionId, {}, 'kort')).status).toBe(400);
    expect((await order(karim, editionId, { copies: 21 })).status).toBe(400);
    expect((await order(karim, editionId, { recipientId: rosa.id })).status).toBe(409);
    await api.database.edition.update({ where: { id: editionId }, data: { status: 'approved' } });
    expect((await order(karim, editionId)).status).toBe(409);
    expect(await api.database.printOrder.count({ where: { editionId } })).toBe(0);
  });

  it('keeps the address of the moment, whatever happens to the recipient', async () => {
    const { lotte, oma, id, made } = await ordered();
    const { updatedAt } = oma;
    const change = {
      updatedAt,
      address: { line1: 'Nieuwstraat 1', postalCode: '1000', city: 'Brussel' },
      postalName: 'Iemand Anders',
    };
    const changed = await send(lotte, 'PATCH', `/recipients/${oma.id}`, change);
    expect(changed.status, changed.text).toBe(200);
    expect((await get(lotte, `/print-orders/${id}`)).json<PrintOrder>().address).toEqual(
      made.address,
    );
    await expect(
      api.database.printOrder.update({
        where: { id },
        data: { shippingAddressSnapshot: { city: 'Brussel' } },
      }),
    ).rejects.toThrow(/never changes/);
  });

  it('shows for whom a copy can be ordered', async () => {
    const { karim, oma, editionId, id } = await ordered();
    const { recipients } = (
      await get(karim, `/editions/${editionId}/print-options`)
    ).json<PrintOptions>();
    expect(recipients).toMatchObject([
      { id: oma.id, address: { city: 'Gent' }, openOrderId: id },
      { displayName: 'Opa', address: { name: 'Opa', city: 'Liège' }, openOrderId: null },
      { displayName: 'Tante Rosa', address: null, openOrderId: null },
    ]);
  });

  it('sends it to the care home of a linked resident, for as long as they are linked', async () => {
    const { karim, lotte, sofie, familyId, editionId } = await setUp();
    const tenantId = await api.createTenant(sofie.accessToken, 'care_organization');
    const organization = await api.database.organization.findUniqueOrThrow({ where: { tenantId } });
    const { id: siteId } = await api.database.organizationSite.create({
      data: {
        organizationId: organization.id,
        name: 'Lindehof',
        address: { line1: 'Lindestraat 40', postalCode: '9000', city: 'Gent', countryCode: 'BE' },
      },
    });
    const now = new Date();
    const resident = await api.database.recipient.create({
      data: {
        tenantId,
        organizationId: organization.id,
        siteId,
        displayName: 'Georges',
        room: '14',
        consentGivenBy: 'resident',
        consentRecordedAt: now,
        consentRecordedBy: sofie.user.id,
      },
    });
    const wish = { recipientId: resident.id };
    expect((await order(karim, editionId, wish)).status).toBe(404);
    await api.database.residentFamilyLink.create({
      data: {
        recipientId: resident.id,
        familyId,
        relationshipLabel: 'Kinderen',
        consentedBy: lotte.user.id,
        consentedAt: now,
        consentVersion: '2027-01',
      },
    });
    const response = await order(karim, editionId, wish);
    expect(response.status, response.text).toBe(201);
    expect(response.json<PrintOrder>().address).toMatchObject({
      name: 'Georges',
      line1: 'Lindestraat 40',
      line2: 'Lindehof, kamer 14',
    });
  });

  it('can be taken back until someone starts', async () => {
    const { karim, editionId, id } = await ordered();
    const cancel = () => send(karim, 'POST', `/print-orders/${id}/cancel`);
    expect((await cancel()).json<PrintOrder>()).toMatchObject({
      status: 'cancelled',
      canCancel: false,
    });
    expect((await cancel()).status).toBe(200);
    expect(await auditOf(id)).toEqual(['print_order.created', 'print_order.cancelled']);
    expect(await statusOf(editionId)).toBe('rendered');

    const again = (await order(karim, editionId)).json<PrintOrder>();
    await api.database.printOrder.update({
      where: { id: again.id },
      data: { status: 'submitted' },
    });
    expect((await send(karim, 'POST', `/print-orders/${again.id}/cancel`)).status).toBe(409);
  });

  it('lets only who ordered turn the mail off', async () => {
    const { karim, lotte, id } = await ordered();
    const off = { notify: false };
    const answer = await send(karim, 'PATCH', `/print-orders/${id}`, off);
    expect(answer.json<PrintOrder>().notify).toBe(false);
    expect((await stored(id)).notify).toBe(false);
    expect((await send(lotte, 'PATCH', `/print-orders/${id}`, off)).status).toBe(409);
  });
});

describe('access', () => {
  it('ends at the border of the family', async () => {
    const { sofie, otherFamilyId, familyId, editionId, id, oma } = await ordered();
    const answers = await Promise.all([
      get(sofie, `/families/${familyId}/print-orders`),
      get(sofie, `/editions/${editionId}/print-options`),
      get(sofie, `/print-orders/${id}`),
      send(sofie, 'PATCH', `/print-orders/${id}`, { notify: false }),
      send(sofie, 'POST', `/print-orders/${id}/cancel`),
      order(sofie, editionId),
      get(sofie, '/print-orders/geen-id'),
    ]);
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
    const own = await get(sofie, `/families/${otherFamilyId}/print-orders`);
    expect(own.json<PrintOrderPage>().items).toEqual([]);
    const cursor = await get(sofie, `/families/${otherFamilyId}/print-orders?cursor=${id}`);
    expect(cursor.status).toBe(400);
    expect((await api.call('GET', `/print-orders/${id}`)).status).toBe(401);

    // Nor can an own edition be sent to somebody else's grandmother.
    const mine = await setUp();
    const wish = { recipientId: oma.id };
    expect((await order(mine.lotte, mine.editionId, wish)).status).toBe(404);
  });

  it('shows a reader how far it is, without the address', async () => {
    const { karim, lotte, editionId } = await setUp('reader');
    expect((await order(karim, editionId)).status).toBe(403);
    const { id } = (await order(lotte, editionId)).json<PrintOrder>();
    const seen = (await get(karim, `/print-orders/${id}`)).json<PrintOrder>();
    expect(seen).toMatchObject({ status: 'queued', address: null, canCancel: false });
    expect((await send(karim, 'POST', `/print-orders/${id}/cancel`)).status).toBe(403);
    expect((await get(karim, `/editions/${editionId}/print-options`)).status).toBe(403);
    const { canPrint } = (await get(karim, `/editions/${editionId}`)).json<EditionDetail>();
    expect(canPrint).toBe(false);
  });

  it('opens the board to the company itself only', async () => {
    const { lotte, sofie, id } = await ordered(inHouse);
    const viewer = await worker('viewer');
    await api.createTenant(sofie.accessToken, 'care_organization');
    for (const person of [lotte, sofie, viewer]) {
      const answers = await Promise.all([
        get(person, '/admin/print-orders'),
        get(person, `/admin/print-orders/${id}`),
        get(person, `/admin/print-orders/${id}/package`),
        send(person, 'POST', `/admin/print-orders/${id}/progress`, { status: 'printing' }),
        send(person, 'POST', `/admin/print-orders/${id}/retry`),
        send(person, 'POST', `/admin/print-orders/${id}/assign`, { provider: 'mock' }),
      ]);
      expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
    }
    expect((await api.call('GET', '/admin/print-orders')).status).toBe(401);
    expect((await get(operator, '/admin/print-orders/geen-id')).status).toBe(404);
  });
});

describe('the production board', () => {
  const report = (id: string, body: object) =>
    send(operator, 'POST', `/admin/print-orders/${id}/progress`, body);

  it('shows parcels, not families', async () => {
    const { id } = await ordered({ ...inHouse, status: 'submitted' });
    const response = await get(operator, '/admin/print-orders?group=to_print&provider=in_house');
    const { items, counts } = response.json<ProductionPage>();
    expect(items.find((item) => item.id === id)).toMatchObject({
      city: 'Gent',
      pageCount: 2,
      nextSteps: ['printing', 'printed', 'shipped', 'delivered'],
      canRetry: false,
      canMoveTo: ['mock', 'external'],
    });
    expect(counts.to_print).toBeGreaterThan(0);
    expect(response.text).not.toMatch(/Jeanne|Oma|Lindestraat|Peeters/);
    const failed = await get(operator, '/admin/print-orders?group=failed');
    expect(failed.json<ProductionPage>().items.map((item) => item.id)).not.toContain(id);
  });

  it('goes through its pages', async () => {
    const first = await ordered();
    const second = await ordered();
    const page = (await get(operator, '/admin/print-orders?limit=1')).json<ProductionPage>();
    expect(page.items[0]?.id).toBe(second.id);
    const next = await get(operator, `/admin/print-orders?limit=1&cursor=${page.nextCursor}`);
    expect(next.json<ProductionPage>().items[0]?.id).toBe(first.id);
  });

  it('follows an order of our own by hand, until it is delivered', async () => {
    const { karim, editionId, id } = await ordered({ ...inHouse, status: 'submitted' });
    const printing = await report(id, { status: 'printing' });
    expect(printing.json<ProductionOrder>().nextSteps).toEqual(['printed', 'shipped', 'delivered']);
    expect((await report(id, { status: 'printing' })).status).toBe(200);
    expect(await statusOf(editionId)).toBe('printing');

    expect((await report(id, { status: 'printed', trackingCode: 'x' })).status).toBe(400);
    const shipped = {
      status: 'shipped',
      carrier: 'bpost',
      trackingCode: '3232',
      trackingUrl: 'https://track.example/3232',
    };
    expect((await report(id, shipped)).status).toBe(200);
    expect((await report(id, { status: 'printed' })).status).toBe(409);
    const seen = (await get(karim, `/print-orders/${id}`)).json<PrintOrder>();
    expect(seen).toMatchObject({
      status: 'shipped',
      tracking: { carrier: 'bpost', code: '3232', url: 'https://track.example/3232' },
      canCancel: false,
    });
    expect(seen.shippedAt).not.toBeNull();
    expect((await report(id, { status: 'delivered' })).status).toBe(200);
    expect(await statusOf(editionId)).toBe('delivered');
    const steps = (await auditOf(id)).filter((action) => action === 'print_order.progressed');
    expect(steps).toHaveLength(3);
  });

  it('leaves the orders of another printer alone, and those without a package', async () => {
    const outside = await ordered({ status: 'submitted' });
    expect((await report(outside.id, { status: 'printing' })).status).toBe(409);
    const waiting = await ordered(inHouse);
    expect((await report(waiting.id, { status: 'printing' })).status).toBe(409);
    expect((await get(operator, `/admin/print-orders/${waiting.id}/package`)).status).toBe(409);
  });

  it('writes down who opens a package', async () => {
    const { id } = await ordered({
      ...inHouse,
      status: 'submitted',
      packageKey: 'print-orders/a.zip',
    });
    const { url } = (await get(operator, `/admin/print-orders/${id}/package`)).json<PrintPackage>();
    expect(url).toContain('X-Amz-Signature');
    expect(await auditOf(id)).toContain('print_order.package_opened');
  });

  it('tries a failed order again, once', async () => {
    const { editionId, id } = await ordered({ status: 'failed', failure: 'rejected' });
    const retry = () => send(operator, 'POST', `/admin/print-orders/${id}/retry`);
    const answers = await Promise.all([retry(), retry(), retry()]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    // The printer refused the first one, so this is a new question.
    expect(await stored(id)).toMatchObject({ status: 'queued', failure: null, submission: 2 });
    expect(await api.queuedPrint('submit', `${id}-2`)).toBe(true);
    expect(await statusOf(editionId)).toBe('queued_for_print');
    await api.database.printOrder.update({ where: { id }, data: { status: 'shipped' } });
    expect((await retry()).status).toBe(409);
  });

  it('asks with the same reference when the printer did not answer', async () => {
    const { id } = await ordered({ status: 'failed', failure: 'unavailable' });
    await send(operator, 'POST', `/admin/print-orders/${id}/retry`);
    expect((await stored(id)).submission).toBe(1);
  });

  it('moves an order to another printer', async () => {
    const { id } = await ordered({ status: 'failed', failure: 'unavailable' });
    const assign = (provider: string) =>
      send(operator, 'POST', `/admin/print-orders/${id}/assign`, { provider });
    expect((await assign('in_house')).json<ProductionOrder>()).toMatchObject({
      provider: 'in_house',
      status: 'queued',
    });
    expect(await api.queuedPrint('cancel', `${id}-1`)).toBe(true);
    expect(await api.queuedPrint('submit', `${id}-2`)).toBe(true);
    expect((await assign('in_house')).status).toBe(200);
    expect((await stored(id)).submission).toBe(2);
    await api.database.printOrder.update({ where: { id }, data: { status: 'printing' } });
    expect((await assign('mock')).status).toBe(409);
    expect((await assign('onbekend')).status).toBe(400);
  });
});

describe('messages of the printer outside', () => {
  const external = { provider: 'external', status: 'submitted' };
  const deliver = (event: object, { secret = printSecret, at = new Date(), body = '' } = {}) => {
    const text = JSON.stringify(event);
    const signature = signPrintEvent(Buffer.from(text), secret, at);
    return api.call('POST', '/webhooks/print/external', {
      body: body || text,
      headers: { 'x-print-signature': signature },
    });
  };

  it('move an order, each of them once', async () => {
    const { editionId, id } = await ordered(external);
    const event = {
      id: randomUUID(),
      reference: `${id}-1`,
      status: 'shipped',
      tracking: { carrier: 'bpost', code: '3232' },
    };
    const answers = await Promise.all([deliver(event), deliver(event), deliver(event)]);
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204]);
    const first = await stored(id);
    expect(first).toMatchObject({ status: 'shipped', carrier: 'bpost', trackingCode: '3232' });
    expect(await statusOf(editionId)).toBe('shipped');

    // The same message again, after the order has been set back by hand.
    await api.database.printOrder.update({ where: { id }, data: { status: 'submitted' } });
    expect((await deliver(event)).status).toBe(204);
    expect((await stored(id)).status).toBe('submitted');
  });

  it('change nothing when they are late, or about a hand-over that was taken back', async () => {
    const { id } = await ordered({ ...external, status: 'shipped', submission: 2 });
    const tell = (reference: string, status: string) =>
      deliver({ id: randomUUID(), reference, status });
    const answers = await Promise.all([
      tell(`${id}-2`, 'printing'),
      tell(`${id}-2`, 'failed'),
      tell(`${id}-1`, 'delivered'),
      tell(`${randomUUID()}-1`, 'delivered'),
      tell('iets', 'delivered'),
    ]);
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 204));
    expect((await stored(id)).status).toBe('shipped');
  });

  it('set an order aside that the printer gives up', async () => {
    const { karim, id } = await ordered(external);
    await deliver({ id: randomUUID(), reference: `${id}-1`, status: 'failed' });
    expect(await stored(id)).toMatchObject({ status: 'failed', failure: 'rejected' });
    expect((await get(karim, `/print-orders/${id}`)).json()).toMatchObject({ canCancel: true });
  });

  it('are refused without a fresh signature over exactly these words', async () => {
    const { id } = await ordered(external);
    const event = { id: randomUUID(), reference: `${id}-1`, status: 'delivered' };
    const old = new Date(Date.now() - 6 * 60_000);
    const answers = await Promise.all([
      deliver(event, { secret: 'een-ander-geheim' }),
      deliver(event, { at: old }),
      deliver(event, { body: JSON.stringify({ ...event, status: 'shipped' }) }),
      api.call('POST', '/webhooks/print/external', { body: event }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([401, 401, 401, 401]);
    expect((await stored(id)).status).toBe('submitted');
    for (const code of ['in_house', 'mock', 'onbekend']) {
      expect((await api.call('POST', `/webhooks/print/${code}`, { body: event })).status).toBe(404);
    }
  });

  it('cannot touch the order of another printer', async () => {
    const { id } = await ordered({ ...inHouse, status: 'submitted' });
    await deliver({ id: randomUUID(), reference: `${id}-1`, status: 'delivered' });
    expect((await stored(id)).status).toBe('submitted');
  });
});

it('never logs an address', async () => {
  await ordered();
  expect(api.logs.length).toBeGreaterThan(0);
  expect(api.logs.join('')).not.toMatch(/Lindestraat|Jeanne|X-Amz-Signature/);
});
