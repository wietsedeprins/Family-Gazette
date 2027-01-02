// Makes a gazette for the demo family through the API and the worker, and downloads the PDF.
// Needs `pnpm db:seed`. Usage: node scripts/smoke-edition.mjs [file.pdf]
// With PRINT=1 it also orders a copy from the mock printer, which takes about five minutes.
/* global Buffer, console, fetch, process, setTimeout */
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const api = `${process.env.API_URL ?? 'http://localhost:3001'}/api/v1`;
let token;

async function call(method, path, body, headers = {}) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body && { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
  return response.json();
}

async function until(id, status) {
  for (let tries = 0; tries < 60; tries += 1) {
    const edition = await call('GET', `/editions/${id}`);
    if (edition.status === status) return edition;
    if (edition.status === 'failed') throw new Error(`The edition failed: ${edition.failure}`);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`The edition did not become ${status}.`);
}

const login = { email: 'lotte@demo.local', password: 'ochtendronde-demo' };
token = (await call('POST', '/auth/login', login)).accessToken;
const family = (await call('GET', '/families')).items.find(
  ({ name }) => name === 'Familie Peeters',
);
const [recipient] = (await call('GET', `/families/${family.id}/recipients`)).items;
const day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
// What an earlier run left behind is used again.
const left = (await call('GET', `/families/${family.id}/editions`)).items.find(
  ({ title, canCompose }) => title === 'Proefkrant' && canCompose,
);
const { id: start } =
  left ??
  (await call('POST', `/families/${family.id}/editions`, {
    recipientId: recipient.id,
    // So that it does not get in the way of a gazette that someone is making.
    publicationType: 'special',
    title: 'Proefkrant',
    periodStart: day(60),
    periodEnd: day(0),
  }));
const { id } = await call('POST', `/editions/${start}/compose`, {});
const { updatedAt, pageCount, issues } = await until(id, 'review');
console.log(`${pageCount} pages to look at, ${issues.length} remarks`);
await call('POST', `/editions/${id}/approve`, { updatedAt });
await until(id, 'rendered');
const { url, sizeBytes } = await call('GET', `/editions/${id}/digital`);
const pdf = Buffer.from(await (await fetch(url)).arrayBuffer());
if (pdf.length !== sizeBytes || pdf.subarray(0, 5).toString() !== '%PDF-') {
  throw new Error('The digital edition is not the PDF that was made.');
}
if (process.argv[2]) await writeFile(process.argv[2], pdf);
if (process.env.PRINT) {
  const key = { 'idempotency-key': randomUUID() };
  const { recipients } = await call('GET', `/editions/${id}/print-options`);
  const wish = { recipientId: recipients.find(({ address }) => address).id };
  const order = await call('POST', `/editions/${id}/print-orders`, wish, key);
  const again = await call('POST', `/editions/${id}/print-orders`, wish, key);
  if (again.id !== order.id) throw new Error('The same key gave two orders.');
  let seen = '';
  for (let tries = 0; seen !== 'delivered'; tries += 1) {
    if (tries > 120) throw new Error(`The order stayed on ${seen}.`);
    const { status } = await call('GET', `/print-orders/${order.id}`);
    if (status === 'failed') throw new Error('The order failed.');
    if (status !== seen) console.log(`Order ${order.number} is ${status}`);
    seen = status;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}
// Reopened and stopped, so the messages can be changed again.
const next = await call('POST', `/editions/${id}/reopen`);
await call('POST', `/editions/${next.id}/cancel`);
console.log(`The digital edition works: ${sizeBytes} bytes`);
