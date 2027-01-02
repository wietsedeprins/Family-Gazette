import { NotFoundException } from '@nestjs/common';
import { z } from 'zod';

/** PostgreSQL raises an error on a malformed id; to a caller that is simply not found. */
export const isUuid = (value: string): boolean => z.uuid().safeParse(value).success;

/** For a route that looks up the row itself, without a guard that checks the id first. */
export const UuidPipe = {
  transform(value: string): string {
    if (!isUuid(value)) throw new NotFoundException('Not found.');
    return value;
  },
};
