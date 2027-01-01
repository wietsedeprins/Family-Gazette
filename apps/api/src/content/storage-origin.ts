import {
  Inject,
  Injectable,
  type PipeTransform,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type { FastifyRequest } from 'fastify';
import { ENV } from '../infrastructure.js';

const RequestHost = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<FastifyRequest>().hostname,
);

/**
 * During development the storage is on `localhost`, which on a phone means the phone itself. A
 * phone therefore gets the address on which it reached the API. Production always uses the
 * configured address, whatever the request says.
 */
@Injectable()
class StorageOriginPipe implements PipeTransform<string, string> {
  constructor(@Inject(ENV) private readonly env: ApiEnv) {}

  transform(requestHost: string): string {
    const origin = new URL(this.env.S3_PUBLIC_ENDPOINT);
    if (this.env.NODE_ENV !== 'production' && origin.hostname === 'localhost') {
      origin.hostname = requestHost;
    }
    return origin.origin;
  }
}

/** Where the client that asks can reach the file storage. */
export const StorageOrigin = () => RequestHost(StorageOriginPipe);
