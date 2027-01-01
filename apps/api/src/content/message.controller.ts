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
  type CreateMessageRequest,
  createMessageRequestSchema,
  type Message,
  type MessagePage,
  type MessageQuery,
  messageQuerySchema,
  type UpdateMessageRequest,
  updateMessageRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { MessageService } from './message.service.js';
import { StorageOrigin } from './storage-origin.js';

@Controller()
export class MessageController {
  constructor(@Inject(MessageService) private readonly messages: MessageService) {}

  @Get('families/:familyId/messages')
  @RequireFamily('messages:read')
  list(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(messageQuerySchema)) query: MessageQuery,
    @StorageOrigin() origin: string,
  ): Promise<MessagePage> {
    return this.messages.list(family, query, origin);
  }

  @Post('families/:familyId/messages')
  @RequireFamily('messages:write')
  create(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(createMessageRequestSchema)) body: CreateMessageRequest,
    @StorageOrigin() origin: string,
  ): Promise<Message> {
    return this.messages.create(family, body, origin);
  }

  @Get('messages/:messageId')
  @RequireFamily('messages:read')
  get(
    @CurrentFamily() family: FamilyAccess,
    @Param('messageId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<Message> {
    return this.messages.get(family, id, origin);
  }

  @Patch('messages/:messageId')
  @RequireFamily('messages:write')
  update(
    @CurrentFamily() family: FamilyAccess,
    @Param('messageId') id: string,
    @Body(new ZodPipe(updateMessageRequestSchema)) body: UpdateMessageRequest,
    @StorageOrigin() origin: string,
  ): Promise<Message> {
    return this.messages.update(family, id, body, origin);
  }

  @Post('messages/:messageId/submit')
  @HttpCode(200)
  @RequireFamily('messages:write')
  submit(
    @CurrentFamily() family: FamilyAccess,
    @Param('messageId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<Message> {
    return this.messages.submit(family, id, origin);
  }

  @Post('messages/:messageId/archive')
  @HttpCode(200)
  @RequireFamily('messages:write')
  archive(
    @CurrentFamily() family: FamilyAccess,
    @Param('messageId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<Message> {
    return this.messages.archive(family, id, origin);
  }

  @Post('messages/:messageId/restore')
  @HttpCode(200)
  @RequireFamily('messages:write')
  restore(
    @CurrentFamily() family: FamilyAccess,
    @Param('messageId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<Message> {
    return this.messages.restore(family, id, origin);
  }

  @Delete('messages/:messageId')
  @HttpCode(204)
  @RequireFamily('messages:write')
  remove(@CurrentFamily() family: FamilyAccess, @Param('messageId') id: string): Promise<void> {
    return this.messages.remove(family, id);
  }
}
