import { randomBytes } from 'node:crypto';

/** Readable, and unique without asking the database: two Peeters families may both register. */
export function createSlug(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '');
  return `${base || 'krant'}-${randomBytes(5).toString('hex')}`;
}
