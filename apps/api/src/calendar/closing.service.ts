import { Inject, Injectable } from '@nestjs/common';
import type { FamilyClosing } from '@fgos/contracts';
import {
  gazetteNameOf,
  gazetteReaderFields,
  messagesForClosing,
  type PrismaClient,
} from '@fgos/database';
import { addDays, closingOf, todayIn } from '@fgos/domain';
import type { FamilyAccess } from '../families/family-member.service.js';
import { DATABASE } from '../infrastructure.js';

@Injectable()
export class ClosingService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async get({ familyId, userId, status }: FamilyAccess): Promise<FamilyClosing> {
    const { closingMail, families } = await this.database.familyMember.findUniqueOrThrow({
      where: { familyId_userId: { familyId, userId } },
      select: {
        closingMail: true,
        families: { select: { ...gazetteReaderFields, closingDay: true, timezone: true } },
      },
    });
    const { closingDay, timezone } = families;
    // A family that takes a break has nothing to hurry for.
    if (closingDay === null || status !== 'active') return { closing: null, mailMe: closingMail };
    const closing = closingOf(closingDay, todayIn(timezone));
    const next = closingOf(closingDay, addDays(closing.closesOn, 1)).closesOn;
    const written = await messagesForClosing(this.database, familyId, closing);
    return {
      closing: {
        closesOn: closing.closesOn,
        daysLeft: closing.daysLeft,
        messages: [...written.values()].reduce((total, count) => total + count, 0),
        wroteMyself: written.has(userId),
        gazetteName: gazetteNameOf(families),
        later: [next, closingOf(closingDay, addDays(next, 1)).closesOn],
      },
      mailMe: closingMail,
    };
  }

  /** Everybody decides this for themselves, in each family. */
  async setMail(actor: FamilyAccess, mailMe: boolean): Promise<FamilyClosing> {
    const { familyId, userId } = actor;
    await this.database.familyMember.update({
      where: { familyId_userId: { familyId, userId } },
      data: { closingMail: mailMe },
    });
    return this.get(actor);
  }
}
