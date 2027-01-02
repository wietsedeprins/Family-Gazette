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
  Put,
  Query,
} from '@nestjs/common';
import {
  type Birthday,
  type BirthdayPage,
  type CreateBirthdayRequest,
  createBirthdayRequestSchema,
  type FamilyClosing,
  type PageQuery,
  pageQuerySchema,
  type UpdateBirthdayRequest,
  updateBirthdayRequestSchema,
  type UpdateClosingMailRequest,
  updateClosingMailRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { BirthdayService } from './birthday.service.js';
import { ClosingService } from './closing.service.js';

@Controller()
export class CalendarController {
  constructor(
    @Inject(BirthdayService) private readonly birthdays: BirthdayService,
    @Inject(ClosingService) private readonly closings: ClosingService,
  ) {}

  @Get('families/:familyId/birthdays')
  @RequireFamily('birthdays:read')
  list(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<BirthdayPage> {
    return this.birthdays.list(family, query);
  }

  @Post('families/:familyId/birthdays')
  @RequireFamily('birthdays:write')
  create(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(createBirthdayRequestSchema)) body: CreateBirthdayRequest,
  ): Promise<Birthday> {
    return this.birthdays.create(family, body);
  }

  @Patch('birthdays/:birthdayId')
  @RequireFamily('birthdays:write')
  update(
    @CurrentFamily() family: FamilyAccess,
    @Param('birthdayId') id: string,
    @Body(new ZodPipe(updateBirthdayRequestSchema)) body: UpdateBirthdayRequest,
  ): Promise<Birthday> {
    return this.birthdays.update(family, id, body);
  }

  @Delete('birthdays/:birthdayId')
  @HttpCode(204)
  @RequireFamily('birthdays:write')
  remove(@CurrentFamily() family: FamilyAccess, @Param('birthdayId') id: string): Promise<void> {
    return this.birthdays.remove(family, id);
  }

  @Get('families/:familyId/closing')
  @RequireFamily('family:read')
  closing(@CurrentFamily() family: FamilyAccess): Promise<FamilyClosing> {
    return this.closings.get(family);
  }

  @Put('families/:familyId/closing/mail')
  @RequireFamily('family:read')
  setMail(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(updateClosingMailRequestSchema)) { mailMe }: UpdateClosingMailRequest,
  ): Promise<FamilyClosing> {
    return this.closings.setMail(family, mailMe);
  }
}
