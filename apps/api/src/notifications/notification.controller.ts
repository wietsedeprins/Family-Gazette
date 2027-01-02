import { Body, Controller, Delete, Get, HttpCode, Inject, Put } from '@nestjs/common';
import {
  type NotificationPreferences,
  notificationPreferencesSchema,
  type RegisterPushDeviceRequest,
  registerPushDeviceRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity } from '../identity/auth.guard.js';
import { NotificationService } from './notification.service.js';

@Controller('me')
export class NotificationController {
  constructor(@Inject(NotificationService) private readonly notifications: NotificationService) {}

  @Get('notifications')
  get(@CurrentIdentity() identity: Identity): Promise<NotificationPreferences> {
    return this.notifications.get(identity);
  }

  @Put('notifications')
  set(
    @CurrentIdentity() identity: Identity,
    @Body(new ZodPipe(notificationPreferencesSchema)) body: NotificationPreferences,
  ): Promise<NotificationPreferences> {
    return this.notifications.set(identity, body);
  }

  @Put('push-device')
  @HttpCode(204)
  register(
    @CurrentIdentity() identity: Identity,
    @Body(new ZodPipe(registerPushDeviceRequestSchema)) { token }: RegisterPushDeviceRequest,
  ): Promise<void> {
    return this.notifications.register(identity, token);
  }

  @Delete('push-device')
  @HttpCode(204)
  forget(@CurrentIdentity() identity: Identity): Promise<void> {
    return this.notifications.forget(identity);
  }
}
