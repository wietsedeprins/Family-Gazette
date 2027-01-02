import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

export { Prisma, type PrismaClient } from '../generated/prisma/client.js';

export * from './account-deletion.js';
export * from './billing.js';
export * from './closing.js';
export * from './print-orders.js';
export * from './scope.js';
export * from './withdrawal.js';

export function createDatabase(connectionString: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString, max: 10, connectionTimeoutMillis: 2_000 }),
  });
}

/** True when a write hit a unique constraint. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
