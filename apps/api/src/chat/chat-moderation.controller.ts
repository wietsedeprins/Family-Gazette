import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type BlockedChatMemberPage,
  type ChatReport,
  type ChatReportPage,
  type ChatReportQuery,
  chatReportQuerySchema,
  type ChatReportReceipt,
  type PageQuery,
  pageQuerySchema,
  type ReportChatMessageRequest,
  reportChatMessageRequestSchema,
  type ResolveChatReportRequest,
  resolveChatReportRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { StorageOrigin } from '../content/storage-origin.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { ChatModerationService } from './chat-moderation.service.js';

@Controller()
export class ChatModerationController {
  constructor(@Inject(ChatModerationService) private readonly moderation: ChatModerationService) {}

  @Post('chat/messages/:chatMessageId/reports')
  @RequireFamily('chat:read')
  report(
    @CurrentFamily() family: FamilyAccess,
    @Param('chatMessageId') messageId: string,
    @Body(new ZodPipe(reportChatMessageRequestSchema)) body: ReportChatMessageRequest,
  ): Promise<ChatReportReceipt> {
    return this.moderation.report(family, messageId, body);
  }

  @Get('families/:familyId/chat/reports')
  @RequireFamily('chat:moderate')
  reports(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(chatReportQuerySchema)) query: ChatReportQuery,
    @StorageOrigin() origin: string,
  ): Promise<ChatReportPage> {
    return this.moderation.reports(family, query, origin);
  }

  @Post('chat/reports/:chatReportId/resolve')
  @HttpCode(200)
  @RequireFamily('chat:moderate')
  resolve(
    @CurrentFamily() family: FamilyAccess,
    @Param('chatReportId') reportId: string,
    @Body(new ZodPipe(resolveChatReportRequestSchema)) { outcome }: ResolveChatReportRequest,
    @StorageOrigin() origin: string,
  ): Promise<ChatReport> {
    return this.moderation.resolve(family, reportId, outcome, origin);
  }

  @Get('families/:familyId/chat/blocked-members')
  @RequireFamily('chat:moderate')
  blocked(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<BlockedChatMemberPage> {
    return this.moderation.blocked(family, query);
  }

  @Put('families/:familyId/chat/blocked-members/:memberId')
  @HttpCode(204)
  @RequireFamily('chat:moderate')
  block(@CurrentFamily() family: FamilyAccess, @Param('memberId') memberId: string): Promise<void> {
    return this.moderation.setBlocked(family, memberId, true);
  }

  @Delete('families/:familyId/chat/blocked-members/:memberId')
  @HttpCode(204)
  @RequireFamily('chat:moderate')
  unblock(
    @CurrentFamily() family: FamilyAccess,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    return this.moderation.setBlocked(family, memberId, false);
  }
}
