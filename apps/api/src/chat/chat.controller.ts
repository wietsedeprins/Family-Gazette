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
  type ChatChanges,
  type ChatChangesQuery,
  chatChangesQuerySchema,
  type ChatHistory,
  type ChatHistoryQuery,
  chatHistoryQuerySchema,
  type ChatMessage,
  type ChatRoom,
  type ChatRoomPage,
  type EditChatMessageRequest,
  editChatMessageRequestSchema,
  type MarkChatReadRequest,
  markChatReadRequestSchema,
  type SendChatMessageRequest,
  sendChatMessageRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { StorageOrigin } from '../content/storage-origin.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { ChatService } from './chat.service.js';

@Controller()
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  @Get('families/:familyId/chat/rooms')
  @RequireFamily('chat:read')
  rooms(@CurrentFamily() family: FamilyAccess): Promise<ChatRoomPage> {
    return this.chat.rooms(family);
  }

  @Get('chat/rooms/:roomId/messages')
  @RequireFamily('chat:read')
  history(
    @CurrentFamily() family: FamilyAccess,
    @Param('roomId') roomId: string,
    @Query(new ZodPipe(chatHistoryQuerySchema)) query: ChatHistoryQuery,
    @StorageOrigin() origin: string,
  ): Promise<ChatHistory> {
    return this.chat.history(family, roomId, query, origin);
  }

  @Get('chat/rooms/:roomId/changes')
  @RequireFamily('chat:read')
  changes(
    @CurrentFamily() family: FamilyAccess,
    @Param('roomId') roomId: string,
    @Query(new ZodPipe(chatChangesQuerySchema)) query: ChatChangesQuery,
    @StorageOrigin() origin: string,
  ): Promise<ChatChanges> {
    return this.chat.changes(family, roomId, query, origin);
  }

  @Post('chat/rooms/:roomId/messages')
  @RequireFamily('chat:write')
  send(
    @CurrentFamily() family: FamilyAccess,
    @Param('roomId') roomId: string,
    @Body(new ZodPipe(sendChatMessageRequestSchema)) body: SendChatMessageRequest,
    @StorageOrigin() origin: string,
  ): Promise<ChatMessage> {
    return this.chat.send(family, roomId, body, origin);
  }

  @Put('chat/rooms/:roomId/read')
  @RequireFamily('chat:read')
  markRead(
    @CurrentFamily() family: FamilyAccess,
    @Param('roomId') roomId: string,
    @Body(new ZodPipe(markChatReadRequestSchema)) { sequence }: MarkChatReadRequest,
  ): Promise<ChatRoom> {
    return this.chat.markRead(family, roomId, sequence);
  }

  @Patch('chat/messages/:chatMessageId')
  @RequireFamily('chat:write')
  edit(
    @CurrentFamily() family: FamilyAccess,
    @Param('chatMessageId') id: string,
    @Body(new ZodPipe(editChatMessageRequestSchema)) body: EditChatMessageRequest,
    @StorageOrigin() origin: string,
  ): Promise<ChatMessage> {
    return this.chat.edit(family, id, body, origin);
  }

  /** Open to readers too: someone whose role changed can still take back their own words. */
  @Delete('chat/messages/:chatMessageId')
  @HttpCode(204)
  @RequireFamily('chat:read')
  remove(@CurrentFamily() family: FamilyAccess, @Param('chatMessageId') id: string): Promise<void> {
    return this.chat.remove(family, id);
  }
}
