import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import {
  type CompleteMockPaymentRequest,
  completeMockPaymentRequestSchema,
  type MockPaymentView,
} from '@fgos/contracts';
import { MockPaymentProvider, type PaymentProviders } from '@fgos/integrations';
import { ZodPipe } from '../common/zod.pipe.js';
import { Public } from '../identity/auth.guard.js';
import { PAYMENTS } from '../infrastructure.js';
import { PaymentService } from './payment.service.js';

/** The payment company has no account here, and nothing that it sends is believed. */
@Controller('webhooks/payments')
export class PaymentWebhookController {
  constructor(@Inject(PaymentService) private readonly payments: PaymentService) {}

  @Public()
  @Post(':providerCode')
  @HttpCode(200)
  receive(@Param('providerCode') code: string, @Body() body: unknown): Promise<void> {
    return this.payments.receive(code, body);
  }
}

/**
 * The page of the pretended payment company. Like a real one it knows nobody: who has the address
 * can pay. Production has no such provider, so there these routes do not exist.
 */
@Controller('mock-payments')
export class MockPaymentController {
  constructor(
    @Inject(PAYMENTS) private readonly providers: PaymentProviders,
    @Inject(PaymentService) private readonly payments: PaymentService,
  ) {}

  @Public()
  @Get(':mockPaymentId')
  async get(@Param('mockPaymentId') id: string): Promise<MockPaymentView> {
    return this.toView(await this.mock.describe(id));
  }

  @Public()
  @Post(':mockPaymentId')
  @HttpCode(200)
  async complete(
    @Param('mockPaymentId') id: string,
    @Body(new ZodPipe(completeMockPaymentRequestSchema)) { outcome }: CompleteMockPaymentRequest,
  ): Promise<MockPaymentView> {
    const view = this.toView(await this.mock.complete(id, outcome));
    // As a real company does. Nothing is lost when this fails, because the worker asks too.
    await this.payments.receive('mock', { id }).catch(() => undefined);
    return view;
  }

  private get mock(): MockPaymentProvider {
    const provider = this.providers.get('mock');
    if (!(provider instanceof MockPaymentProvider)) throw new NotFoundException('Not found.');
    return provider;
  }

  private toView(payment: Awaited<ReturnType<MockPaymentProvider['describe']>>): MockPaymentView {
    if (!payment) throw new NotFoundException('Not found.');
    const { description, amountMinor, currency, status, returnUrl, providerCustomerId } = payment;
    const recurring = providerCustomerId !== null;
    return { description, amountMinor, currency, status, recurring, returnUrl };
  }
}
