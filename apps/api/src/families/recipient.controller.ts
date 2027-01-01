import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type CreateRecipientRequest,
  createRecipientRequestSchema,
  type LifecycleQuery,
  lifecycleQuerySchema,
  type Recipient,
  type RecipientPage,
  type UpdateRecipientRequest,
  updateRecipientRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentFamily, RequireFamily } from './family.guard.js';
import type { FamilyAccess } from './family-member.service.js';
import { RecipientService } from './recipient.service.js';

@Controller()
export class RecipientController {
  constructor(@Inject(RecipientService) private readonly recipients: RecipientService) {}

  @Get('families/:familyId/recipients')
  @RequireFamily('recipients:read')
  list(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(lifecycleQuerySchema)) query: LifecycleQuery,
  ): Promise<RecipientPage> {
    return this.recipients.list(family, query);
  }

  @Post('families/:familyId/recipients')
  @RequireFamily('recipients:manage')
  create(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(createRecipientRequestSchema)) body: CreateRecipientRequest,
  ): Promise<Recipient> {
    return this.recipients.create(family, body);
  }

  @Get('recipients/:recipientId')
  @RequireFamily('recipients:read')
  get(
    @CurrentFamily() family: FamilyAccess,
    @Param('recipientId') recipientId: string,
  ): Promise<Recipient> {
    return this.recipients.get(family, recipientId);
  }

  @Patch('recipients/:recipientId')
  @RequireFamily('recipients:manage')
  update(
    @CurrentFamily() family: FamilyAccess,
    @Param('recipientId') recipientId: string,
    @Body(new ZodPipe(updateRecipientRequestSchema)) body: UpdateRecipientRequest,
  ): Promise<Recipient> {
    return this.recipients.update(family, recipientId, body);
  }

  @Delete('recipients/:recipientId')
  @HttpCode(204)
  @RequireFamily('recipients:manage')
  archive(
    @CurrentFamily() family: FamilyAccess,
    @Param('recipientId') recipientId: string,
  ): Promise<void> {
    return this.recipients.archive(family, recipientId);
  }
}
