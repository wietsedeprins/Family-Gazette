import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { loadWorkerEnv, type WorkerEnv } from '@fgos/config';
import { createDatabase, type PrismaClient } from '@fgos/database';
import { PROCESS_MEDIA, uploadKey, variantKey } from '@fgos/domain';
import { type ObjectStorage, S3ObjectStorage } from '@fgos/integrations';
import { Queue } from 'bullmq';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanUpMedia, processMedia } from '../src/media.js';
import { createMediaWorker } from '../src/media-queue.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');

let env: WorkerEnv;
let database: PrismaClient;
let storage: ObjectStorage;
let owner: { tenantId: string; familyId: string; uploadedBy: string };

beforeAll(async () => {
  env = loadWorkerEnv();
  database = createDatabase(env.DATABASE_URL);
  storage = S3ObjectStorage.fromEnv(env);
  const user = await database.user.create({
    data: { email: `${randomUUID()}@voorbeeld.be`, displayName: 'Lotte' },
  });
  const tenant = await database.tenant.create({
    data: { name: 'Test', slug: randomUUID(), tenantType: 'consumer' },
  });
  const family = await database.family.create({
    data: { tenantId: tenant.id, name: 'Test', slug: 'test', createdBy: user.id },
  });
  owner = { tenantId: tenant.id, familyId: family.id, uploadedBy: user.id };
});
afterAll(async () => {
  await database.tenant.delete({ where: { id: owner.tenantId } });
  await database.user.delete({ where: { id: owner.uploadedBy } });
  await database.$disconnect();
});

const heic = () => readFileSync('test/fixtures/zee.heic');
const picture = (width = 2_000, height = 1_000) =>
  sharp({ create: { width, height, channels: 3, background: '#2f7d6b' } });

/** A small PNG that says it is large, as a decompression bomb does. Making a real one takes seconds. */
function claiming(png: Buffer, width: number, height: number): Buffer {
  const changed = Buffer.from(png);
  // The header chunk: its name at 12, both sizes at 16 and 20, and its checksum at 29.
  changed.writeUInt32BE(width, 16);
  changed.writeUInt32BE(height, 20);
  changed.writeUInt32BE(crc32(changed.subarray(12, 29)), 29);
  return changed;
}

/** A photo as it is after the API accepted it. */
async function uploaded(body: Uint8Array, mimeType = 'image/jpeg', change: object = {}) {
  const id = randomUUID();
  await storage.write(uploadKey(id), body, mimeType);
  await database.mediaAsset.create({
    data: {
      id,
      ...owner,
      storageKey: `media/${id}`,
      originalFilename: 'foto',
      mimeType,
      sizeBytes: body.length,
      processingStatus: 'processing',
      ...change,
    },
  });
  return id;
}

const stored = (id: string) => database.mediaAsset.findUniqueOrThrow({ where: { id } });

async function rejectionOf(id: string) {
  await processMedia({ database, storage }, id);
  const { processingStatus, rejectionReason } = await stored(id);
  expect(processingStatus).toBe('rejected');
  expect(await storage.size(uploadKey(id))).toBeUndefined();
  return rejectionReason;
}

describe('processing', () => {
  it('makes three sizes the right way up, without where the photo was taken', async () => {
    const original = await picture()
      .withExif({ IFD0: { Copyright: 'Lotte' }, IFD3: { GPSLatitudeRef: 'N' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    const id = await uploaded(original);
    await processMedia({ database, storage }, id);

    expect(await stored(id)).toMatchObject({
      processingStatus: 'ready',
      width: 1_000,
      height: 2_000,
      checksumSha256: createHash('sha256').update(original).digest('hex'),
    });
    const shape = async (variant: 'thumbnail' | 'display' | 'print') => {
      const { format, width, height, exif, orientation } = await sharp(
        await storage.read(variantKey(id, variant)),
      ).metadata();
      expect([exif, orientation]).toEqual([undefined, undefined]);
      return [format, width, height];
    };
    expect(await shape('thumbnail')).toEqual(['webp', 240, 480]);
    expect(await shape('display')).toEqual(['webp', 800, 1_600]);
    expect(await shape('print')).toEqual(['jpeg', 1_000, 2_000]);
    expect(await storage.size(uploadKey(id))).toBeUndefined();

    // A second run, for a job that came twice, finds nothing to do.
    await processMedia({ database, storage }, id);
    expect((await stored(id)).processingStatus).toBe('ready');
  });

  it('converts the photos of an iPhone', async () => {
    const id = await uploaded(heic(), 'image/heic');
    await processMedia({ database, storage }, id);
    expect(await stored(id)).toMatchObject({ processingStatus: 'ready', width: 320, height: 240 });
    const grass = await sharp(await storage.read(variantKey(id, 'print')))
      .extract({ left: 10, top: 200, width: 20, height: 20 })
      .toBuffer();
    const { channels } = await sharp(grass).stats();
    const [red = 0, green = 0, blue = 0] = channels.map(({ mean }) => mean);
    expect(Math.abs(red - 47) + Math.abs(green - 125) + Math.abs(blue - 107)).toBeLessThan(30);
  });

  it('puts a transparent PNG on white', async () => {
    const png = sharp({ create: { width: 300, height: 300, channels: 4, background: '#0000' } });
    const id = await uploaded(await png.png().toBuffer(), 'image/png');
    await processMedia({ database, storage }, id);
    const { channels } = await sharp(await storage.read(variantKey(id, 'print'))).stats();
    expect(channels.every(({ min }) => min >= 254)).toBe(true);
  });
});

describe('refusing', () => {
  it('finds what the API could not see', async () => {
    const jpeg = await picture(400, 300).jpeg().toBuffer();
    const png = await picture(400, 300).png().toBuffer();
    expect(await rejectionOf(await uploaded(png, 'image/jpeg'))).toBe('unsupported');
    const other = { checksumSha256: 'a'.repeat(64) };
    expect(await rejectionOf(await uploaded(jpeg, 'image/jpeg', other))).toBe('checksum_mismatch');
    const size = { sizeBytes: jpeg.length + 1 };
    expect(await rejectionOf(await uploaded(jpeg, 'image/jpeg', size))).toBe('size_mismatch');
  });

  it('stops at files that are broken, too small or too large', async () => {
    const small = await picture(400, 199).jpeg().toBuffer();
    expect(await rejectionOf(await uploaded(small))).toBe('bad_dimensions');
    const bomb = claiming(await picture(400, 300).png().toBuffer(), 12_000, 7_000);
    expect(await rejectionOf(await uploaded(bomb, 'image/png'))).toBe('bad_dimensions');
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500, 7)]);
    expect(await rejectionOf(await uploaded(broken))).toBe('unreadable');
    const half = heic().subarray(0, 900);
    expect(await rejectionOf(await uploaded(half, 'image/heic'))).toBe('unreadable');
  });
});

describe('the queue', () => {
  /** Runs one job against a storage that fails the first times that it is written to. */
  async function run(failures: number) {
    const id = await uploaded(await picture(400, 300).jpeg().toBuffer());
    const name = `media-test-${randomUUID()}`;
    const write = vi.fn(storage.write.bind(storage));
    for (let i = 0; i < failures; i++) write.mockRejectedValueOnce(new Error('storage is away'));
    const flaky = Object.assign(Object.create(storage) as ObjectStorage, { write });
    const queue = new Queue(name, { connection: { url: env.REDIS_URL } });
    const worker = createMediaWorker(env.REDIS_URL, { database, storage: flaky }, name);
    try {
      await queue.add(PROCESS_MEDIA, { mediaId: id }, { attempts: 2, backoff: 10 });
      await vi.waitFor(
        async () => expect((await stored(id)).processingStatus).not.toBe('processing'),
        { timeout: 10_000, interval: 50 },
      );
    } finally {
      await worker.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
    return id;
  }

  it('tries again when the storage was away for a moment', async () => {
    const id = await run(1);
    expect((await stored(id)).processingStatus).toBe('ready');
  });

  it('marks a photo as failed after the last attempt and keeps the upload', async () => {
    const id = await run(6);
    expect((await stored(id)).processingStatus).toBe('failed');
    expect(await storage.size(uploadKey(id))).toBeGreaterThan(0);
  });
});

it('cleans up photos without a message after a day, and work that got lost', async () => {
  const jpeg = await picture(400, 300).jpeg().toBuffer();
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1_000);
  const abandoned = await uploaded(jpeg, 'image/jpeg', {
    processingStatus: 'pending',
    createdAt: daysAgo(2),
  });
  const recent = await uploaded(jpeg, 'image/jpeg', { processingStatus: 'pending' });
  const used = await uploaded(jpeg, 'image/jpeg', { createdAt: daysAgo(2) });
  const { tenantId, familyId, uploadedBy: authorId } = owner;
  await database.message.create({
    data: {
      ...{ tenantId, familyId, authorId, body: '' },
      messageMedia: { create: { mediaAssetId: used } },
    },
  });
  await cleanUpMedia({ database, storage });
  expect(await database.mediaAsset.findUnique({ where: { id: abandoned } })).toBeNull();
  expect(await storage.size(uploadKey(abandoned))).toBeUndefined();
  expect((await stored(recent)).processingStatus).toBe('pending');
  expect((await stored(used)).processingStatus).toBe('failed');
  await database.message.deleteMany({ where: { familyId } });
});
