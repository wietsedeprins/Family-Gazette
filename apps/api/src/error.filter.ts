import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ErrorResponse } from '@fgos/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Gives every error the envelope from docs/API.md and keeps internals out of the response. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const correlationId = String(http.getRequest<FastifyRequest>().id);
    const known = exception instanceof HttpException;
    const status = known ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    if (!known) {
      const name = exception instanceof Error ? exception.name : 'UnknownError';
      this.logger.error(`Unhandled ${name} (correlationId=${correlationId})`);
    }

    const body: ErrorResponse = {
      error: {
        code: HttpStatus[status] ?? 'ERROR',
        message: known ? exception.message : 'Something went wrong.',
        correlationId,
      },
    };
    void reply.status(status).send(body);
  }
}
