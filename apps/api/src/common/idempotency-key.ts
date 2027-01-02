import { BadRequestException, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { idempotencyKeySchema } from '@fgos/contracts';
import type { FastifyRequest } from 'fastify';

/** What the client calls this one intention. Asking again with the same key changes nothing. */
export const IdempotencyKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const { headers } = context.switchToHttp().getRequest<FastifyRequest>();
    const key = idempotencyKeySchema.safeParse(headers['idempotency-key']);
    if (!key.success) throw new BadRequestException('Invalid value for: Idempotency-Key');
    return key.data;
  },
);
