import { Inject, Injectable } from '@nestjs/common';
import type { NotificationPreferences } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import { defaultNotificationPreferences } from '@fgos/domain';
import type { Identity } from '../identity/auth.guard.js';
import { DATABASE } from '../infrastructure.js';

const fields = {
  closing: true,
  birthdays: true,
  messages: true,
  chat: true,
  gazette: true,
} as const;

/** Of the person who asks, and never of a family or of somebody else. */
@Injectable()
export class NotificationService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async get({ user }: Identity): Promise<NotificationPreferences> {
    const stored = await this.database.notificationPreference.findUnique({
      where: { userId: user.id },
      select: fields,
    });
    return stored ?? defaultNotificationPreferences;
  }

  set({ user }: Identity, wishes: NotificationPreferences): Promise<NotificationPreferences> {
    return this.database.notificationPreference.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...wishes },
      update: { ...wishes, updatedAt: new Date() },
      select: fields,
    });
  }

  /** A phone belongs to the session that it is signed in with, and to no other. */
  async register({ sessionId }: Identity, token: string): Promise<void> {
    await this.database.$transaction(async (tx) => {
      await tx.pushDevice.deleteMany({ where: { token, sessionId: { not: sessionId } } });
      await tx.pushDevice.upsert({
        where: { sessionId },
        create: { sessionId, token },
        update: { token },
      });
    });
  }

  async forget({ sessionId }: Identity): Promise<void> {
    await this.database.pushDevice.deleteMany({ where: { sessionId } });
  }
}
