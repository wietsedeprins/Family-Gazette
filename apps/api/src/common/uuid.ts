import { z } from 'zod';

/** PostgreSQL raises an error on a malformed id; to a caller that is simply not found. */
export const isUuid = (value: string): boolean => z.uuid().safeParse(value).success;
