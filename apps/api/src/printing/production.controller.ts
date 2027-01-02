import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type AssignPrinterRequest,
  assignPrinterRequestSchema,
  type PrintPackage,
  type ProductionOrder,
  type ProductionPage,
  type ProductionQuery,
  productionQuerySchema,
  type ReportProgressRequest,
  reportProgressRequestSchema,
} from '@fgos/contracts';
import { UuidPipe } from '../common/uuid.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { StorageOrigin } from '../content/storage-origin.js';
import { Operator, PlatformGuard } from './platform.guard.js';
import { ProductionService } from './production.service.js';

@Controller('admin/print-orders')
@UseGuards(PlatformGuard)
export class ProductionController {
  constructor(@Inject(ProductionService) private readonly production: ProductionService) {}

  @Get()
  list(@Query(new ZodPipe(productionQuerySchema)) query: ProductionQuery): Promise<ProductionPage> {
    return this.production.list(query);
  }

  @Get(':orderId')
  get(@Param('orderId', UuidPipe) id: string): Promise<ProductionOrder> {
    return this.production.get(id);
  }

  @Get(':orderId/package')
  package(
    @Operator() operatorId: string,
    @Param('orderId', UuidPipe) id: string,
    @StorageOrigin() origin: string,
  ): Promise<PrintPackage> {
    return this.production.package(operatorId, id, origin);
  }

  @Post(':orderId/progress')
  @HttpCode(200)
  report(
    @Operator() operatorId: string,
    @Param('orderId', UuidPipe) id: string,
    @Body(new ZodPipe(reportProgressRequestSchema)) body: ReportProgressRequest,
  ): Promise<ProductionOrder> {
    return this.production.report(operatorId, id, body);
  }

  @Post(':orderId/retry')
  @HttpCode(200)
  retry(
    @Operator() operatorId: string,
    @Param('orderId', UuidPipe) id: string,
  ): Promise<ProductionOrder> {
    return this.production.retry(operatorId, id);
  }

  @Post(':orderId/assign')
  @HttpCode(200)
  assign(
    @Operator() operatorId: string,
    @Param('orderId', UuidPipe) id: string,
    @Body(new ZodPipe(assignPrinterRequestSchema)) { provider }: AssignPrinterRequest,
  ): Promise<ProductionOrder> {
    return this.production.assign(operatorId, id, provider);
  }
}
