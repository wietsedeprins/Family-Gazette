import { describe, expect, it } from 'vitest';
import { loadApiEnv, loadEnv } from './index.js';

const valid = {
  DATABASE_URL: 'postgresql://user:s3cret@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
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

describe('loadApiEnv', () => {
  const api = { ...valid, JWT_ACCESS_SECRET: 'x'.repeat(32) };

  it('reads durations as seconds', () => {
    expect(loadApiEnv({ ...api, REFRESH_TOKEN_TTL: '7d' })).toMatchObject({
      ACCESS_TOKEN_TTL: 900,
      REFRESH_TOKEN_TTL: 604_800,
      TRUST_PROXY_HOPS: 0,
    });
  });

  it('needs a long signing secret', () => {
    expect(() => loadApiEnv(valid)).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => loadApiEnv({ ...api, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('refuses the local signing secret in production', () => {
    const JWT_ACCESS_SECRET = 'local_dev_access_secret_change_me_32_chars';
    expect(() => loadApiEnv({ ...api, NODE_ENV: 'production', JWT_ACCESS_SECRET })).toThrow(
      /local-only secret/,
    );
  });

  it('refuses a mail provider that delivers nothing in production', () => {
    const production = { ...api, NODE_ENV: 'production' };
    expect(() => loadApiEnv(production)).toThrow(/EMAIL_PROVIDER/);
    expect(loadApiEnv({ ...production, EMAIL_PROVIDER: 'smtp' }).EMAIL_PROVIDER).toBe('smtp');
  });
});
