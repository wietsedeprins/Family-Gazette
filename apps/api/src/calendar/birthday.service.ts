import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  Birthday,
  BirthdayPage,
  CreateBirthdayRequest,
  PageQuery,
  UpdateBirthdayRequest,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { nextCelebration, todayIn } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { assertCurrent } from '../families/family.service.js';
import { assertOpen, type FamilyAccess, lockFamily } from '../families/family-member.service.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';

/** More than any family has, and few enough to sort here and to print. */
const MAX_BIRTHDAYS = 200;

const fields = {
  id: true,
  name: true,
  day: true,
  month: true,
  year: true,
  updatedAt: true,
  families: { select: { timezone: true } },
} satisfies Prisma.BirthdaySelect;
type BirthdayRow = Prisma.BirthdayGetPayload<{ select: typeof fields }>;

function toBirthday({ families, ...row }: BirthdayRow, familyId: string): Birthday {
  const next = nextCelebration(row, todayIn(families.timezone));
  return { ...row, familyId, next, updatedAt: row.updatedAt.toISOString() };
}

@Injectable()
export class BirthdayService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  /** From today on. The order follows from the day it is, so the database cannot sort it. */
  async list({ familyId }: FamilyAccess, { cursor, limit }: PageQuery): Promise<BirthdayPage> {
    const rows = await this.database.birthday.findMany({
      where: { familyId },
      take: MAX_BIRTHDAYS,
      select: fields,
    });
    const key = ({ next, id }: Birthday) => `${next.date} ${id}`;
    const sorted = rows
      .map((row) => toBirthday(row, familyId))
      .sort((a, b) => (key(a) < key(b) ? -1 : 1));
    const start = cursor ? sorted.findIndex(({ id }) => id === cursor) + 1 : 0;
    if (cursor && start === 0) throw new BadRequestException('Invalid value for: cursor');
    return toPage(sorted.slice(start, start + limit + 1), limit, (birthday) => birthday);
  }

  create(actor: FamilyAccess, birthday: CreateBirthdayRequest): Promise<Birthday> {
    assertOpen(actor);
    const { familyId, tenantId, userId } = actor;
    return this.database.$transaction(async (tx) => {
      await lockFamily(tx, familyId);
      if ((await tx.birthday.count({ where: { familyId } })) >= MAX_BIRTHDAYS) {
        throw new ConflictException(`A family keeps at most ${MAX_BIRTHDAYS} birthdays.`);
      }
      const row = await tx.birthday.create({
        data: { ...birthday, familyId, tenantId, createdBy: userId },
        select: fields,
      });
      await this.audit(tx, actor, 'birthday.created', row.id);
      return toBirthday(row, familyId);
    });
  }

  update(
    actor: FamilyAccess,
    id: string,
    { updatedAt, ...birthday }: UpdateBirthdayRequest,
  ): Promise<Birthday> {
    assertOpen(actor);
    return this.database.$transaction(async (tx) => {
      const stored = await this.lock(tx, actor, id);
      assertCurrent(stored.updatedAt, updatedAt);
      const row = await tx.birthday.update({
        where: { id },
        data: { ...birthday, updatedAt: new Date() },
        select: fields,
      });
      await this.audit(tx, actor, 'birthday.updated', id);
      return toBirthday(row, actor.familyId);
    });
  }

  /** Gazettes that were made keep what they say. */
  remove(actor: FamilyAccess, id: string): Promise<void> {
    assertOpen(actor);
    return this.database.$transaction(async (tx) => {
      await this.lock(tx, actor, id);
      await tx.birthday.delete({ where: { id } });
      await this.audit(tx, actor, 'birthday.deleted', id);
    });
  }

  private async lock(tx: Prisma.TransactionClient, { familyId }: FamilyAccess, id: string) {
    await tx.$queryRaw`SELECT 1 FROM birthdays WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.birthday.findFirst({ where: { id, familyId }, select: fields });
    if (!row) throw new NotFoundException('Not found.');
    return row;
  }

  private audit(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: FamilyAccess,
    action: 'birthday.created' | 'birthday.updated' | 'birthday.deleted',
    resourceId: string,
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'birthday',
      resourceId,
    });
  }
}
