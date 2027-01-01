import { Inject, Injectable } from '@nestjs/common';
import { CHAT_EVENTS_CHANNEL, type ChatEvent, type ChatEventPublisher } from '@fgos/domain';
import type { Redis } from 'ioredis';
import { REDIS } from '../infrastructure.js';

/** Redis reaches every API instance, so a later gateway can listen on any of them. */
@Injectable()
export class ChatEvents implements ChatEventPublisher {
  constructor(@Inject(REDIS) private readonly redis: Pick<Redis, 'publish'>) {}

  async publish(event: ChatEvent): Promise<void> {
    await this.redis.publish(CHAT_EVENTS_CHANNEL, JSON.stringify(event)).catch(() => undefined);
  }
}
