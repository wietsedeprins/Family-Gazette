import { describe, expect, it } from 'vitest';
import { loadEnv } from './index.js';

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
