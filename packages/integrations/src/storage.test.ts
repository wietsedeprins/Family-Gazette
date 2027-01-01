import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { S3ObjectStorage } from './index.js';

const storage = new S3ObjectStorage({
  endpoint: 'http://storage:8333',
  publicEndpoint: 'https://files.voorbeeld.be',
  region: 'eu-west-1',
  bucket: 'krant',
  accessKey: 'sleutel',
  secretKey: 'geheim',
  forcePathStyle: true,
});

beforeEach(() => void vi.useFakeTimers({ now: new Date('2027-01-02T09:03:00Z') }));
afterEach(() => void vi.useRealTimers());

it('signs an upload for one type and one size', async () => {
  const request = { key: 'uploads/1', contentType: 'image/png', sizeBytes: 7 };
  const { url, headers } = await storage.signUpload({ ...request, expiresInSeconds: 300 });
  const { origin, pathname, searchParams } = new URL(url);
  expect(origin + pathname).toBe('https://files.voorbeeld.be/krant/uploads/1');
  expect(searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
  expect(searchParams.get('X-Amz-Expires')).toBe('300');
  expect(headers).toEqual({ 'content-type': 'image/png' });
  expect(url).not.toContain('geheim');
});

it('gives the same address within ten minutes, for the origin of the client', async () => {
  const first = await storage.signDownload('media/1/display.webp');
  vi.setSystemTime(new Date('2027-01-02T09:09:59Z'));
  expect(await storage.signDownload('media/1/display.webp')).toBe(first);
  vi.setSystemTime(new Date('2027-01-02T09:10:00Z'));
  expect(await storage.signDownload('media/1/display.webp')).not.toBe(first);
  const local = await storage.signDownload('media/1/display.webp', 'http://192.168.0.5:9000');
  expect(local).toMatch(/^http:\/\/192\.168\.0\.5:9000\/krant\/media\/1\/display\.webp\?/);
});
