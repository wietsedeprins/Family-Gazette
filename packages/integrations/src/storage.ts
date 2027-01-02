import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface UploadRequest {
  key: string;
  contentType: string;
  sizeBytes: number;
  expiresInSeconds: number;
}

export interface SignedUpload {
  url: string;
  /** The signature covers these, so the upload fails without exactly the same values. */
  headers: Record<string, string>;
}

/** Private files. Browsers and phones only ever get an address that is signed for one of them. */
export interface ObjectStorage {
  /** The origin is where the client reaches the storage; by default the configured one. */
  signUpload(request: UploadRequest, origin?: string): Promise<SignedUpload>;
  signDownload(key: string, origin?: string): Promise<string>;
  /** Size in bytes, or undefined when there is no such file. */
  size(key: string): Promise<number | undefined>;
  read(key: string, range?: { bytes: number }): Promise<Uint8Array>;
  write(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** For what is too large to keep in memory. The largest file is 5 GB. */
  writeFile(key: string, path: string, contentType: string): Promise<void>;
  /** Files that do not exist are fine. */
  remove(keys: string[]): Promise<void>;
  /** Everything under a folder, whose name ends with a slash. */
  removeFolder(folder: string): Promise<void>;
}

/** The variables that `@fgos/config` checks. */
interface StorageVariables {
  S3_ENDPOINT: string;
  S3_PUBLIC_ENDPOINT: string;
  S3_REGION: string;
  S3_BUCKET: string;
  S3_ACCESS_KEY: string;
  S3_SECRET_KEY: string;
  S3_FORCE_PATH_STYLE: boolean;
}

export interface S3Options {
  endpoint: string;
  publicEndpoint: string;
  region: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  forcePathStyle: boolean;
}

const DOWNLOAD_WINDOW_SECONDS = 10 * 60;

/** SeaweedFS locally, any S3-compatible service in production. */
export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;
  private readonly signers = new Map<string, S3Client>();

  constructor(private readonly options: S3Options) {
    this.client = this.connect(options.endpoint);
  }

  static fromEnv(env: StorageVariables): S3ObjectStorage {
    return new S3ObjectStorage({
      endpoint: env.S3_ENDPOINT,
      publicEndpoint: env.S3_PUBLIC_ENDPOINT,
      region: env.S3_REGION,
      bucket: env.S3_BUCKET,
      accessKey: env.S3_ACCESS_KEY,
      secretKey: env.S3_SECRET_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    });
  }

  async signUpload(
    { key, contentType, sizeBytes, expiresInSeconds }: UploadRequest,
    origin?: string,
  ): Promise<SignedUpload> {
    const command = new PutObjectCommand({
      Bucket: this.options.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: sizeBytes,
    });
    const url = await getSignedUrl(this.signer(origin), command, {
      expiresIn: expiresInSeconds,
      signableHeaders: new Set(['host', 'content-type', 'content-length']),
    });
    // Every client sets content-length by itself, and browsers refuse to let a page do it.
    return { url, headers: { 'content-type': contentType } };
  }

  /** Signs per window of ten minutes, so a browser sees the same address again and can cache. */
  signDownload(key: string, origin?: string): Promise<string> {
    const window = DOWNLOAD_WINDOW_SECONDS * 1_000;
    return getSignedUrl(
      this.signer(origin),
      new GetObjectCommand({ Bucket: this.options.bucket, Key: key }),
      {
        expiresIn: 2 * DOWNLOAD_WINDOW_SECONDS,
        signingDate: new Date(Math.floor(Date.now() / window) * window),
      },
    );
  }

  async size(key: string): Promise<number | undefined> {
    try {
      const command = new HeadObjectCommand({ Bucket: this.options.bucket, Key: key });
      return (await this.client.send(command)).ContentLength;
    } catch (error) {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) {
        return undefined;
      }
      throw error;
    }
  }

  async read(key: string, range?: { bytes: number }): Promise<Uint8Array> {
    const { Body } = await this.client.send(
      new GetObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        ...(range && { Range: `bytes=0-${range.bytes - 1}` }),
      }),
    );
    if (!Body) throw new Error('The storage returned an empty answer.');
    return Body.transformToByteArray();
  }

  async write(key: string, body: Uint8Array, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        // A key is written once and never changes, and only the person who asked may keep it.
        CacheControl: 'private, max-age=86400, immutable',
      }),
    );
  }

  async writeFile(key: string, path: string, contentType: string): Promise<void> {
    const { size } = await stat(path);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        Body: createReadStream(path),
        ContentLength: size,
        ContentType: contentType,
        CacheControl: 'private, no-store',
      }),
    );
  }

  async remove(keys: string[]): Promise<void> {
    const { Errors } = await this.client.send(
      new DeleteObjectsCommand({
        Bucket: this.options.bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    if (Errors?.length) throw new Error(`The storage kept ${Errors.length} files.`);
  }

  async removeFolder(folder: string): Promise<void> {
    // Without the slash, `editions/1` would take `editions/10` along.
    if (!/^[^/].*\/$/.test(folder)) throw new Error('The name of a folder ends with a slash.');
    for (;;) {
      const { Contents = [], IsTruncated } = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.options.bucket, Prefix: folder }),
      );
      const keys = Contents.flatMap(({ Key }) => (Key ? [Key] : []));
      if (keys.length > 0) await this.remove(keys);
      if (!IsTruncated || keys.length === 0) return;
    }
  }

  /** The host is part of the signature, so each origin needs a client of its own. */
  private signer(origin = this.options.publicEndpoint): S3Client {
    let signer = this.signers.get(origin);
    if (!signer) {
      signer = this.connect(origin);
      this.signers.set(origin, signer);
    }
    return signer;
  }

  private connect(endpoint: string): S3Client {
    const { region, accessKey, secretKey, forcePathStyle } = this.options;
    return new S3Client({
      endpoint,
      region,
      forcePathStyle,
      credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
      // The default adds a checksum to a signed address that no browser can fulfil.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
}
