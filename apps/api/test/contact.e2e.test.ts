import { companySchema } from '@fgos/contracts';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { randomAddress, TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  vi.stubEnv('CONTACT_EMAIL', 'vragen@voorbeeld.be');
  vi.stubEnv('CONTACT_PHONE', '');
  vi.stubEnv('SELLER_ADDRESS', '');
  vi.stubEnv('SELLER_VAT_NUMBER', '');
  api = await TestApi.start();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await api.close();
});

const body = {
  topic: 'care-home',
  name: 'Lotte <b>Peeters</b>',
  email: 'lotte@voorbeeld.be',
  message: 'Kan oma de krant krijgen?\n\nZe woont in een woonzorgcentrum.',
};

it('mails a question of somebody without an account, and lets us answer it', async () => {
  expect((await api.call('POST', '/contact', { body })).status).toBe(204);
  const mail = api.mail.sent.at(-1);
  expect(mail).toMatchObject({
    to: 'vragen@voorbeeld.be',
    replyTo: 'lotte@voorbeeld.be',
    subject: 'Vraag via de website: Een woonzorgcentrum',
  });
  expect(mail?.text).toContain(body.message);
  expect(mail?.html).toContain('Lotte &lt;b&gt;Peeters');
  expect(mail?.html).not.toContain('<b>Peeters');
  expect(api.logs.join('')).not.toContain('lotte@voorbeeld.be');
  expect(api.logs.join('')).not.toContain('Kan oma');
});

it('refuses what is not a question', async () => {
  const refused = [
    { ...body, topic: 'reclame' },
    { ...body, email: 'lotte@voorbeeld.be\nBcc: iemand@voorbeeld.be' },
    { ...body, message: 'Dag' },
    { ...body, to: 'iemand@voorbeeld.be' },
  ];
  for (const wrong of refused) {
    expect((await api.call('POST', '/contact', { body: wrong })).status).toBe(400);
  }
});

it('says so when the mail was not sent', async () => {
  const send = vi.spyOn(api.mail, 'send').mockRejectedValueOnce(new Error('lotte@voorbeeld.be?'));
  expect((await api.call('POST', '/contact', { body })).status).toBe(503);
  send.mockRestore();
  expect(api.logs.join('')).not.toContain('lotte@voorbeeld.be');
});

it('stops somebody who keeps sending', async () => {
  const address = randomAddress();
  const answers = [];
  for (let i = 0; i < 11; i++) {
    answers.push((await api.call('POST', '/contact', { body, address })).status);
  }
  expect(answers.at(-1)).toBe(429);
});

it('tells who we are, and what is not filled in yet', async () => {
  const response = await api.call('GET', '/company');
  expect(companySchema.parse(response.json())).toEqual({
    name: null,
    address: null,
    email: 'vragen@voorbeeld.be',
    phone: null,
    vatNumber: null,
  });
});
