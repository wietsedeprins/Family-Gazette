import {
  Controller,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  type RawBodyRequest,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { PrintProviderCode } from '@fgos/domain';
import type { PrintProviders } from '@fgos/integrations';
import type { FastifyRequest } from 'fastify';
import { Public } from '../identity/auth.guard.js';
import { PRINTERS } from '../infrastructure.js';
import { ProductionService } from './production.service.js';

/** Printers have no account. The signature says that a message is theirs. */
@Controller('webhooks/print')
export class PrintWebhookController {
  constructor(
    @Inject(PRINTERS) private readonly printers: PrintProviders,
    @Inject(ProductionService) private readonly production: ProductionService,
  ) {}

  @Post(':providerCode')
  @HttpCode(204)
  @Public()
  async receive(
    @Param('providerCode') code: string,
    @Headers('x-print-signature') signature: string | undefined,
    @Req() request: RawBodyRequest<FastifyRequest>,
  ): Promise<void> {
    const printer = this.printers.get(code as PrintProviderCode);
    if (!printer?.readEvent) throw new NotFoundException('Not found.');
    const event = request.rawBody && printer.readEvent(request.rawBody, signature ?? '');
    if (!event) throw new UnauthorizedException('This message could not be verified.');
    await this.production.receive(printer.code, event);
  }
}
