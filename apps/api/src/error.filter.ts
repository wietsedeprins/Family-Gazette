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

/** Fastify reports an unreadable or oversized body with an error of its own. */
function requestErrorStatus(exception: unknown): number {
  const status = exception instanceof Error && 'statusCode' in exception && exception.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500
    ? status
    : HttpStatus.INTERNAL_SERVER_ERROR;
}

/** Gives every error the envelope from docs/API.md and keeps internals out of the response. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const correlationId = String(http.getRequest<FastifyRequest>().id);
    const known = exception instanceof HttpException;
    const status = known ? exception.getStatus() : requestErrorStatus(exception);

    if (!known && status >= 500) {
      const name = exception instanceof Error ? exception.name : 'UnknownError';
      this.logger.error(`Unhandled ${name} (correlationId=${correlationId})`);
    }

    const body: ErrorResponse = {
      error: {
        code: HttpStatus[status] ?? 'ERROR',
        message: known
          ? exception.message
          : status < 500
            ? 'The request could not be read.'
            : 'Something went wrong.',
        correlationId,
      },
    };
    void reply.status(status).send(body);
  }
}
