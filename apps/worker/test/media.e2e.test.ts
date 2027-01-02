import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { loadWorkerEnv, type WorkerEnv } from '@fgos/config';
import { createDatabase, type PrismaClient } from '@fgos/database';
import { type PhotoEdit, untouchedPhoto } from '@fgos/contracts';
import { mediaKeys, originalKey, PROCESS_MEDIA, uploadKey, variantKey } from '@fgos/domain';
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

describe('the photo that is kept', () => {
  const pixelsOf = async (bytes: Uint8Array) => sharp(bytes).raw().toBuffer();
  const kept = async (body: Uint8Array, mimeType: string) => {
    const id = await uploaded(body, mimeType);
    await processMedia({ database, storage }, id);
    expect((await stored(id)).processingStatus).toBe('ready');
    return storage.read(originalKey(id));
  };

  it.each([
    ['plain', false],
    ['progressive', true],
  ])(
    'is the %s JPEG that was sent, in full size, without the place and the second picture',
    async (_kind, progressive) => {
      // Noise fills the file with every kind of byte. One small piece of it, again and again, is quick.
      const noise = await sharp({
        create: {
          ...{ width: 200, height: 240, channels: 3, background: '#888' },
          noise: { type: 'gaussian', mean: 128, sigma: 40 },
        },
      })
        .png()
        .toBuffer();
      const sent = await sharp(
        await picture(5_200, 240)
          .composite([{ input: noise, tile: true }])
          .jpeg({ quality: 93, progressive })
          .toBuffer(),
      )
        .keepIccProfile()
        .withIccProfile('p3')
        .withExif({ IFD0: { Copyright: 'Lotte' }, IFD3: { GPSLatitudeRef: 'N' } })
        .withMetadata({ orientation: 6, icc: 'p3' })
        .jpeg({ quality: 93, progressive })
        .toBuffer();
      const second = await picture(300, 300)
        .withExif({ IFD3: { GPSLatitudeRef: 'N' } })
        .jpeg()
        .toBuffer();
      const original = await kept(Buffer.concat([sent, second]), 'image/jpeg');
      const { width, height, orientation, icc, exif } = await sharp(original).metadata();
      expect([width, height, orientation]).toEqual([5_200, 240, 6]);
      expect(icc).toBeDefined();
      expect(exif?.length).toBeLessThan(40);
      expect(Buffer.from(original).includes('Lotte')).toBe(false);
      expect((await pixelsOf(original)).equals(await pixelsOf(sent))).toBe(true);
    },
  );

  it('is a PNG without loss for everything else', async () => {
    const png = await picture(6_000, 300).composite([
      { input: { create: { width: 50, height: 50, channels: 4, background: '#f008' } } },
    ]);
    const sent = await png
      .withExif({ IFD0: { Copyright: 'Lotte' } })
      .png()
      .toBuffer();
    const original = await kept(sent, 'image/png');
    expect(await sharp(original).metadata()).toMatchObject({ format: 'png', width: 6_000 });
    expect((await sharp(original).metadata()).exif).toBeUndefined();
    expect((await pixelsOf(original)).equals(await pixelsOf(sent))).toBe(true);
    const fromPhone = await sharp(await kept(heic(), 'image/heic')).metadata();
    expect(fromPhone).toMatchObject({ format: 'png', width: 320, height: 240 });
  });
});

describe('editing', () => {
  /** Red and green above blue and white, each 400 by 300. */
  async function quarters() {
    const square = (background: string, left: number, top: number) => ({
      input: { create: { width: 400, height: 300, channels: 3 as const, background } },
      left,
      top,
    });
    const body = await picture(800, 600)
      .composite([
        square('#c00000', 0, 0),
        square('#00c000', 400, 0),
        square('#0000c0', 0, 300),
        square('#c0c0c0', 400, 300),
      ])
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .toBuffer();
    const id = await uploaded(body);
    await processMedia({ database, storage }, id);
    return id;
  }

  async function edited(sourceMediaId: string, change: Partial<PhotoEdit>) {
    const id = await uploaded(Buffer.from('-'), 'image/jpeg', {
      sourceMediaId,
      edit: { ...untouchedPhoto, ...change },
    });
    // An edited photo was never uploaded.
    await storage.remove([uploadKey(id)]);
    await processMedia({ database, storage }, id);
    return id;
  }

  /** The colour in the middle of a quarter of the print version. */
  async function colourAt(id: string, x: number, y: number) {
    const print = await storage.read(variantKey(id, 'print'));
    const { width, height } = await sharp(print).metadata();
    const spot = { left: Math.round(x * width) - 5, top: Math.round(y * height) - 5 };
    const pixels = await sharp(print)
      .extract({ ...spot, width: 10, height: 10 })
      .toBuffer();
    return (await sharp(pixels).stats()).channels.map(({ mean }) => Math.round(mean));
  }
  const near = (colour: number[], expected: number[]) =>
    colour.forEach((value, at) => expect(Math.abs(value - (expected[at] ?? 0))).toBeLessThan(5));

  it('turns first and then cuts, and leaves the first photo alone', async () => {
    const source = await quarters();
    const before = await storage.read(variantKey(source, 'print'));
    // A quarter turn to the right brings blue to the top left and red to the top right.
    const right = { x: 0.5, y: 0, width: 0.5, height: 0.5 };
    const id = await edited(source, { turn: 90, crop: right });
    expect(await stored(id)).toMatchObject({
      processingStatus: 'ready',
      width: 300,
      height: 400,
    });
    near(await colourAt(id, 0.5, 0.5), [192, 0, 0]);
    expect(await storage.size(variantKey(id, 'thumbnail'))).toBeGreaterThan(0);
    expect(Buffer.from(before).equals(await storage.read(variantKey(source, 'print')))).toBe(true);
  });

  it('sets the light and the colour as the screens show it', async () => {
    const source = await quarters();
    near(await colourAt(await edited(source, { brightness: -50 }), 0.75, 0.75), [96, 96, 96]);
    near(await colourAt(await edited(source, { contrast: 50 }), 0.75, 0.75), [224, 224, 224]);
    near(await colourAt(await edited(source, { saturation: -50 }), 0.25, 0.25), [41, 41, 41]);
  });

  it('starts from the full size, and from the print version when that is all there is', async () => {
    const wide = await uploaded(await picture(8_000, 400).jpeg().toBuffer());
    await processMedia({ database, storage }, wide);
    expect((await stored(wide)).width).toBe(5_000);
    const half = { crop: { x: 0, y: 0, width: 0.5, height: 1 } };
    expect((await stored(await edited(wide, half))).width).toBe(4_000);
    await storage.remove([originalKey(wide)]);
    expect((await stored(await edited(wide, half))).width).toBe(2_500);
  });

  it('keeps the first photo as long as an edited one needs it', async () => {
    const source = await quarters();
    const id = await edited(source, { turn: 180 });
    const { tenantId, familyId, uploadedBy: authorId } = owner;
    await database.message.create({
      data: {
        ...{ tenantId, familyId, authorId, body: '' },
        messageMedia: { create: { mediaAssetId: id } },
      },
    });
    await database.mediaAsset.updateMany({
      where: { id: { in: [source, id] } },
      data: { createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1_000) },
    });
    const files = async (of: string) =>
      (await Promise.all(mediaKeys(of).map((key) => storage.size(key)))).filter(Boolean).length;
    await cleanUpMedia({ database, storage });
    expect([await files(source), await files(id)]).toEqual([4, 3]);

    await database.message.deleteMany({ where: { familyId } });
    await cleanUpMedia({ database, storage });
    await cleanUpMedia({ database, storage });
    expect([await files(source), await files(id)]).toEqual([0, 0]);
    expect(await database.mediaAsset.count({ where: { id: { in: [source, id] } } })).toBe(0);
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
