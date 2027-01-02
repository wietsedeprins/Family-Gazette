import {
  BadRequestException,
  Body,
  Controller,
  createParamDecorator,
  type ExecutionContext,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type CreatePrintOrder,
  createPrintOrderRequestSchema,
  idempotencyKeySchema,
  type PrintOptions,
  type PrintOrder,
  type PrintOrderPage,
  type PrintOrderQuery,
  printOrderQuerySchema,
  type UpdatePrintOrderRequest,
  updatePrintOrderRequestSchema,
} from '@fgos/contracts';
import type { FastifyRequest } from 'fastify';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { PrintOrderService } from './print-order.service.js';

const IdempotencyKey = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const { headers } = context.switchToHttp().getRequest<FastifyRequest>();
  const key = idempotencyKeySchema.safeParse(headers['idempotency-key']);
  if (!key.success) throw new BadRequestException('Invalid value for: Idempotency-Key');
  return key.data;
});

@Controller()
export class PrintOrderController {
  constructor(@Inject(PrintOrderService) private readonly orders: PrintOrderService) {}

  @Get('editions/:editionId/print-options')
  @RequireFamily('editions:manage')
  options(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
  ): Promise<PrintOptions> {
    return this.orders.options(family, id);
  }

  @Post('editions/:editionId/print-orders')
  @RequireFamily('editions:manage')
  create(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @IdempotencyKey() key: string,
    @Body(new ZodPipe(createPrintOrderRequestSchema)) body: CreatePrintOrder,
  ): Promise<PrintOrder> {
    return this.orders.create(family, id, key, body);
  }

  @Get('families/:familyId/print-orders')
  @RequireFamily('editions:read')
  list(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(printOrderQuerySchema)) query: PrintOrderQuery,
  ): Promise<PrintOrderPage> {
    return this.orders.list(family, query);
  }

  @Get('print-orders/:printOrderId')
  @RequireFamily('editions:read')
  get(
    @CurrentFamily() family: FamilyAccess,
    @Param('printOrderId') id: string,
  ): Promise<PrintOrder> {
    return this.orders.get(family, id);
  }

  @Patch('print-orders/:printOrderId')
  @RequireFamily('editions:read')
  update(
    @CurrentFamily() family: FamilyAccess,
    @Param('printOrderId') id: string,
    @Body(new ZodPipe(updatePrintOrderRequestSchema)) body: UpdatePrintOrderRequest,
  ): Promise<PrintOrder> {
    return this.orders.update(family, id, body);
  }

  @Post('print-orders/:printOrderId/cancel')
  @HttpCode(200)
  @RequireFamily('editions:manage')
  cancel(
    @CurrentFamily() family: FamilyAccess,
    @Param('printOrderId') id: string,
  ): Promise<PrintOrder> {
    return this.orders.cancel(family, id);
  }
}
