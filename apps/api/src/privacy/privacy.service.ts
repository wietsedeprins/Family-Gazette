import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type { DataDownload, DataOverview, DataRequest } from '@fgos/contracts';
import {
  isUniqueViolation,
  planAccountDeletion,
  type Prisma,
  type PrismaClient,
} from '@fgos/database';
import { type EmailProvider, letter, type ObjectStorage } from '@fgos/integrations';
import { type AuditEvent, recordAudit } from '../common/audit.js';
import { verifyPassword } from '../identity/passwords.js';
import { DATABASE, EMAIL, ENV, STORAGE } from '../infrastructure.js';
import { DataQueue } from './data-queue.js';

type Row = Prisma.DataRequestGetPayload<object>;

// The database's check constraints guarantee the unions.
const toRequest = (row: Row): DataRequest => ({
  id: row.id,
  kind: row.kind as DataRequest['kind'],
  status:
    row.status === 'ready' && row.expiresAt && row.expiresAt <= new Date()
      ? 'expired'
      : (row.status as DataRequest['status']),
  createdAt: row.createdAt.toISOString(),
  scheduledFor: row.scheduledFor?.toISOString() ?? null,
  expiresAt: row.expiresAt?.toISOString() ?? null,
  sizeBytes: row.fileSizeBytes === null ? null : Number(row.fileSizeBytes),
});

/** What somebody can ask about their own data: a copy of it, and the end of the account. */
@Injectable()
export class PrivacyService {
  private readonly logger = new Logger(PrivacyService.name);

  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(STORAGE) private readonly storage: ObjectStorage,
    @Inject(EMAIL) private readonly email: EmailProvider,
    @Inject(DataQueue) private readonly queue: DataQueue,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  async overview(userId: string): Promise<DataOverview> {
    const newest = (kind: string) =>
      this.database.dataRequest.findFirst({
        where: { userId, kind },
        orderBy: { createdAt: 'desc' },
      });
    const [lastExport, deletion, plan] = await Promise.all([
      newest('export'),
      newest('deletion'),
      planAccountDeletion(this.database, userId),
    ]);
    return {
      export: lastExport && toRequest(lastExport),
      deletion: deletion && toRequest(deletion),
      blockers: plan.blockers,
      goesAlong: plan.goesAlong.map(({ name }) => name),
      deletionDays: this.env.ACCOUNT_DELETION_DAYS,
    };
  }

  /** Asking again while one is being made gives that one. */
  async askExport(userId: string): Promise<DataRequest> {
    const row = await this.open(
      { userId, kind: 'export', status: 'queued' },
      'data.export_requested',
    );
    try {
      await this.queue.export(row.id);
    } catch (error) {
      await this.database.dataRequest.updateMany({
        where: { id: row.id, status: 'queued' },
        data: { status: 'failed', completedAt: new Date() },
      });
      throw error;
    }
    return toRequest(row);
  }

  async askDeletion(userId: string, password: string): Promise<DataRequest> {
    const user = await this.database.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw new ForbiddenException('The password is incorrect.');
    }
    const { blockers } = await planAccountDeletion(this.database, userId);
    if (blockers.length > 0) {
      throw new ConflictException('Others would be left without anybody in charge.');
    }
    const scheduledFor = new Date(Date.now() + this.env.ACCOUNT_DELETION_DAYS * 86_400_000);
    const row = await this.open(
      { userId, kind: 'deletion', status: 'scheduled', scheduledFor },
      'account.deletion_requested',
    );
    const date = new Intl.DateTimeFormat('nl-BE', {
      dateStyle: 'long',
      timeZone: 'Europe/Brussels',
    }).format(row.scheduledFor ?? scheduledFor);
    // Somebody else may have asked this, so the owner of the address has to hear of it.
    await this.email
      .send(
        letter({
          to: user.email,
          subject: `Je account verdwijnt op ${date}`,
          heading: 'Je account wordt verwijderd',
          intro: `Op ${date} verwijderen we je account. Tot dan verandert er niets, en kun je je nog bedenken.`,
          action: 'Toch houden',
          link: `${this.env.APP_URL.replace(/\/$/, '')}/gegevens`,
          closing:
            'Heb je dit niet zelf gevraagd? Meld je dan aan, houd je account en kies een nieuw wachtwoord.',
        }),
      )
      .catch(() => this.logger.warn(`Data request ${row.id}: the mail was not sent`));
    return toRequest(row);
  }

  async cancelDeletion(userId: string, id: string): Promise<DataRequest> {
    return this.database.$transaction(async (tx) => {
      // Together with the status, so it cannot cross the worker that is starting on it.
      const { count } = await tx.dataRequest.updateMany({
        where: { id, userId, kind: 'deletion', status: 'scheduled' },
        data: { status: 'cancelled', completedAt: new Date() },
      });
      const row = await tx.dataRequest.findFirst({ where: { id, userId, kind: 'deletion' } });
      if (!row) throw new NotFoundException('Not found.');
      if (count > 0) await this.audit(tx, row, 'account.deletion_cancelled');
      else if (row.status !== 'cancelled') throw new ConflictException('This is over already.');
      return toRequest(row);
    });
  }

  async download(userId: string, id: string, origin: string): Promise<DataDownload> {
    const row = await this.database.dataRequest.findFirst({
      where: { id, userId, kind: 'export', status: 'ready', expiresAt: { gt: new Date() } },
    });
    if (!row?.storageKey) throw new NotFoundException('Not found.');
    await this.audit(this.database, row, 'data.export_downloaded');
    return { url: await this.storage.signDownload(row.storageKey, origin) };
  }

  private async open(
    data: Prisma.DataRequestUncheckedCreateInput,
    action: AuditEvent['action'],
  ): Promise<Row> {
    try {
      return await this.database.$transaction(async (tx) => {
        const row = await tx.dataRequest.create({ data });
        await this.audit(tx, row, action);
        return row;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const { userId, kind, status } = data;
      const row = await this.database.dataRequest.findFirst({ where: { userId, kind, status } });
      if (!row) throw new ConflictException('Try again.');
      return row;
    }
  }

  private audit(
    tx: Prisma.TransactionClient,
    { id, userId }: Row,
    action: AuditEvent['action'],
  ): Promise<void> {
    return recordAudit(tx, {
      actorUserId: userId,
      action,
      resourceType: 'data_request',
      resourceId: id,
    });
  }
}
