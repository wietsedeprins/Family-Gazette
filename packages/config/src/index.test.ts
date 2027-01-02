import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultCatalogue, loadApiEnv, loadEnv, loadWorkerEnv } from './index.js';

const valid = {
  DATABASE_URL: 'postgresql://user:s3cret@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
};

const storage = {
  S3_ENDPOINT: 'http://localhost:9000',
  S3_REGION: 'eu-west-1',
  S3_BUCKET: 'krant',
  S3_ACCESS_KEY: 'sleutel',
  S3_SECRET_KEY: 'geheim',
};

const paid = {
  PAYMENT_PROVIDER: 'mollie',
  MOLLIE_API_KEY: `live_${'k'.repeat(30)}`,
  GIFT_CODE_SECRET: 'g'.repeat(32),
  API_URL: 'https://api.voorbeeld.be',
  SELLER_ADDRESS: 'Lindestraat 1, 9000 Gent',
  SELLER_VAT_NUMBER: 'BE0000000000',
  CONTACT_EMAIL: 'vragen@voorbeeld.be',
};

describe('loadEnv', () => {
  it('applies defaults', () => {
    expect(loadEnv(valid)).toMatchObject({ NODE_ENV: 'development', API_PORT: 3001 });
  });

  it('names the variable that is missing', () => {
    expect(() => loadEnv({ REDIS_URL: valid.REDIS_URL })).toThrow(/DATABASE_URL/);
  });

  it('never repeats a value in the error', () => {
    const attempt = () => loadEnv({ ...valid, DATABASE_URL: 'mysql://user:s3cret@host/db' });
    expect(attempt).toThrow(/DATABASE_URL/);
    expect(attempt).not.toThrow(/s3cret/);
  });

  it('refuses the local password in production', () => {
    const env = {
      ...valid,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://familygazette:local_only_change_me@db:5432/app',
    };
    expect(() => loadEnv(env)).toThrow(/local-only password/);
  });
});

describe('loadWorkerEnv', () => {
  it('uses one address for the storage unless told otherwise', () => {
    const env = { ...valid, ...storage, S3_FORCE_PATH_STYLE: 'true' };
    expect(loadWorkerEnv(env)).toMatchObject({
      S3_PUBLIC_ENDPOINT: 'http://localhost:9000',
      S3_FORCE_PATH_STYLE: true,
    });
    const S3_PUBLIC_ENDPOINT = 'https://files.voorbeeld.be';
    expect(loadWorkerEnv({ ...env, S3_PUBLIC_ENDPOINT })).toMatchObject({ S3_PUBLIC_ENDPOINT });
  });

  it('refuses the local storage key in production', () => {
    const env = { ...valid, ...storage, NODE_ENV: 'production', S3_SECRET_KEY: 'change_me' };
    expect(() => loadWorkerEnv(env)).toThrow(/S3_SECRET_KEY/);
  });
});

describe('providers of translations and suggestions', () => {
  const env = { ...valid, ...storage };

  it('are mocks unless told otherwise, in the order of the list', () => {
    expect(loadWorkerEnv(env)).toMatchObject({
      TRANSLATION_PROVIDER: ['mock'],
      AI_PROVIDER: ['mock'],
      ASSISTANCE_TIMEOUT: 20,
    });
    expect(loadWorkerEnv({ ...env, AI_PROVIDER: 'none' }).AI_PROVIDER).toEqual([]);
    expect(() => loadWorkerEnv({ ...env, AI_PROVIDER: 'mock,onbekend' })).toThrow(/AI_PROVIDER/);
  });

  it('are never mocks in production', () => {
    const production = {
      ...env,
      ...paid,
      NODE_ENV: 'production',
      TRANSLATION_PROVIDER: 'none',
      PRINT_PROVIDER: 'in_house',
      EMAIL_PROVIDER: 'smtp',
      PUSH_PROVIDER: 'none',
    };
    expect(() => loadWorkerEnv(production)).toThrow(/AI_PROVIDER/);
    expect(loadWorkerEnv({ ...production, AI_PROVIDER: 'none' }).TRANSLATION_PROVIDER).toEqual([]);
  });
});

describe('printers', () => {
  const env = { ...valid, ...storage };
  const outside = {
    PRINT_API_URL: 'https://drukker.example',
    PRINT_API_KEY: 'k'.repeat(16),
    PRINT_WEBHOOK_SECRET: 's'.repeat(32),
  };
  const empty = { PRINT_API_URL: '', PRINT_API_KEY: '', PRINT_WEBHOOK_SECRET: '' };

  it('outside need an address, a key and a secret, or none of them', () => {
    expect(loadWorkerEnv({ ...env, ...empty }).PRINT_API_URL).toBeUndefined();
    expect(loadWorkerEnv({ ...env, ...outside })).toMatchObject(outside);
    const half = { ...env, ...outside, PRINT_WEBHOOK_SECRET: '' };
    expect(() => loadWorkerEnv(half)).toThrow(/PRINT_API_URL/);
    const { PRINT_API_KEY } = outside;
    expect(() => loadWorkerEnv({ ...env, PRINT_API_KEY })).toThrow(/PRINT_API_URL/);
    const external = { ...env, ...empty, PRINT_PROVIDER: 'external' };
    expect(() => loadWorkerEnv(external)).toThrow(/PRINT_API_URL/);
    expect(loadWorkerEnv({ ...external, ...outside }).PRINT_PROVIDER).toBe('external');
  });

  it('are real in production, and get addresses over https only', () => {
    const production = {
      ...env,
      ...paid,
      NODE_ENV: 'production',
      TRANSLATION_PROVIDER: 'none',
      AI_PROVIDER: 'none',
      EMAIL_PROVIDER: 'smtp',
      PUSH_PROVIDER: 'none',
    };
    expect(() => loadWorkerEnv(production)).toThrow(/PRINT_PROVIDER/);
    const external = { ...production, ...outside, PRINT_PROVIDER: 'external' };
    expect(loadWorkerEnv(external).PRINT_PROVIDER).toBe('external');
    const open = { ...external, PRINT_API_URL: 'http://drukker.example' };
    expect(() => loadWorkerEnv(open)).toThrow(/https/);
  });
});

it('takes a known printer only', () => {
  const env = { ...valid, ...storage };
  expect(loadWorkerEnv(env).PRINT_PROVIDER).toBe('mock');
  expect(loadWorkerEnv({ ...env, PRINT_PROVIDER: 'in_house' }).PRINT_PROVIDER).toBe('in_house');
  expect(() => loadWorkerEnv({ ...env, PRINT_PROVIDER: 'onbekend' })).toThrow(/PRINT_PROVIDER/);
});

describe('loadApiEnv', () => {
  const noMocks = {
    ...paid,
    TRANSLATION_PROVIDER: 'none',
    AI_PROVIDER: 'none',
    PRINT_PROVIDER: 'in_house',
  };

  const api = { ...valid, ...storage, JWT_ACCESS_SECRET: 'x'.repeat(32) };

  it('reads durations as seconds', () => {
    expect(loadApiEnv({ ...api, REFRESH_TOKEN_TTL: '7d' })).toMatchObject({
      ACCESS_TOKEN_TTL: 900,
      REFRESH_TOKEN_TTL: 604_800,
      TRUST_PROXY_HOPS: 0,
    });
  });

  it('needs a long signing secret', () => {
    expect(() => loadApiEnv({ ...valid, ...storage })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => loadApiEnv({ ...api, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('refuses the local signing secret in production', () => {
    const JWT_ACCESS_SECRET = 'local_dev_access_secret_change_me_32_chars';
    expect(() =>
      loadApiEnv({
        ...api,
        ...noMocks,
        EMAIL_PROVIDER: 'smtp',
        PUSH_PROVIDER: 'none',
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET,
      }),
    ).toThrow(/local-only secret/);
  });

  it('has no metrics without a token, and no local token in production', () => {
    expect(loadApiEnv({ ...api, METRICS_TOKEN: '' }).METRICS_TOKEN).toBeUndefined();
    expect(() => loadApiEnv({ ...api, METRICS_TOKEN: 'kort' })).toThrow(/METRICS_TOKEN/);
    const production = {
      ...api,
      ...noMocks,
      EMAIL_PROVIDER: 'smtp',
      PUSH_PROVIDER: 'none',
      NODE_ENV: 'production',
    };
    const METRICS_TOKEN = 'local_dev_metrics_change_me';
    expect(() => loadApiEnv({ ...production, METRICS_TOKEN })).toThrow(/METRICS_TOKEN/);
  });

  it('keeps things for the periods of docs/PRIVACY.md, and never for no time at all', () => {
    expect(loadApiEnv(api)).toMatchObject({ ACCOUNT_DELETION_DAYS: 30, DATA_EXPORT_DAYS: 7 });
    expect(() => loadApiEnv({ ...api, ACCOUNT_DELETION_DAYS: '0' })).toThrow(
      /ACCOUNT_DELETION_DAYS/,
    );
  });

  it('refuses a mail provider that delivers nothing in production', () => {
    const production = { ...api, ...noMocks, PUSH_PROVIDER: 'none', NODE_ENV: 'production' };
    expect(() => loadApiEnv(production)).toThrow(/EMAIL_PROVIDER/);
    expect(loadApiEnv({ ...production, EMAIL_PROVIDER: 'smtp' }).EMAIL_PROVIDER).toBe('smtp');
    const mock = { ...production, EMAIL_PROVIDER: 'smtp', PUSH_PROVIDER: 'mock' };
    expect(() => loadApiEnv(mock)).toThrow(/PUSH_PROVIDER/);
    expect(loadApiEnv({ ...mock, PUSH_PROVIDER: 'expo' }).PUSH_PROVIDER).toBe('expo');
  });
});

describe('payments', () => {
  const env = { ...valid, ...storage };
  const production = {
    ...env,
    ...paid,
    NODE_ENV: 'production',
    TRANSLATION_PROVIDER: 'none',
    AI_PROVIDER: 'none',
    PRINT_PROVIDER: 'in_house',
    EMAIL_PROVIDER: 'smtp',
    PUSH_PROVIDER: 'none',
  };

  it('are pretended on a computer of our own, with the plans of this repository', () => {
    const { PAYMENT_PROVIDER, catalogue } = loadWorkerEnv({ ...env, MOLLIE_API_KEY: '' });
    expect(PAYMENT_PROVIDER).toBe('mock');
    expect(catalogue).toEqual(defaultCatalogue);
    expect(() => loadWorkerEnv({ ...env, PAYMENT_PROVIDER: 'mollie' })).toThrow(/MOLLIE_API_KEY/);
  });

  it.each([
    ['PAYMENT_PROVIDER', 'mock'],
    ['GIFT_CODE_SECRET', 'local_dev_gift_secret_change_me_32_chars'],
    ['API_URL', 'http://api.voorbeeld.be'],
    ['SELLER_ADDRESS', ''],
    ['CONTACT_EMAIL', ''],
  ])('need a real %s in production', (name, value) => {
    expect(loadWorkerEnv(production).PAYMENT_PROVIDER).toBe('mollie');
    expect(() => loadWorkerEnv({ ...production, [name]: value })).toThrow(new RegExp(name));
  });

  it('take other plans from a file, and refuse a wrong one', () => {
    const PLANS_FILE = join(mkdtempSync(join(tmpdir(), 'plans-')), 'plans.json');
    const [plan] = defaultCatalogue.plans;
    const write = (plans: unknown[]) =>
      writeFileSync(PLANS_FILE, JSON.stringify({ ...defaultCatalogue, plans }));
    write([{ ...plan, monthMinor: 595 }]);
    expect(loadWorkerEnv({ ...env, PLANS_FILE }).catalogue.plans[0]?.monthMinor).toBe(595);
    write([{ ...plan, monthMinor: 5.95 }]);
    expect(() => loadWorkerEnv({ ...env, PLANS_FILE })).toThrow(/plans\.0\.monthMinor/);
    write([plan, plan]);
    expect(() => loadWorkerEnv({ ...env, PLANS_FILE })).toThrow(/twice/);
    expect(() => loadWorkerEnv({ ...env, PLANS_FILE: '/weg.json' })).toThrow(/PLANS_FILE/);
  });
});
