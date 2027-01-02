import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type { NewPasswordRequest } from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { type EmailProvider, letter } from '@fgos/integrations';
import { recordAudit } from '../common/audit.js';
import { createToken, hashToken } from '../common/tokens.js';
import { DATABASE, EMAIL, ENV } from '../infrastructure.js';
import { hashPassword } from './passwords.js';

const HOUR = 60 * 60 * 1_000;
const validFor = { reset_password: HOUR, confirm_email: 7 * 24 * HOUR } as const;
type Purpose = keyof typeof validFor;

const invalid = () => new BadRequestException('This link does not work any more. Ask a new one.');

/** What we do with a link that only the owner of an e-mail address can open. */
@Injectable()
export class AccountMailService {
  private readonly logger = new Logger(AccountMailService.name);

  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(EMAIL) private readonly email: EmailProvider,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'APP_URL'>,
  ) {}

  /**
   * Returns at once, whether or not the address has an account. Waiting for the mail server would
   * tell the difference.
   */
  askForNewPassword(email: string): void {
    this.inBackground(async () => {
      const user = await this.database.user.findUnique({ where: { email } });
      if (user?.status !== 'active') return;
      // Links that were sent earlier keep working, because mails can arrive in another order.
      const token = await this.createLink(this.database, user.id, 'reset_password');
      await recordAudit(this.database, {
        action: 'account.password_reset_asked',
        resourceType: 'user',
        resourceId: user.id,
      });
      await this.email.send(
        letter({
          to: user.email,
          subject: 'Kies een nieuw wachtwoord',
          heading: 'Een nieuw wachtwoord',
          intro: 'Iemand vroeg een nieuw wachtwoord voor dit e-mailadres. De link werkt één uur.',
          action: 'Kies een nieuw wachtwoord',
          link: this.link('wachtwoord/nieuw', token),
          closing: 'Was jij dat niet? Dan hoef je niets te doen, en verandert er niets.',
        }),
      );
    });
  }

  /** Every device has to sign in again: whoever knew the old password must not stay inside. */
  async setNewPassword({ token, password }: NewPasswordRequest): Promise<void> {
    // Before the work of a hash, and again below, where it counts.
    if (
      !(await this.database.accountToken.count({ where: this.usable(token, 'reset_password') }))
    ) {
      throw invalid();
    }
    const passwordHash = await hashPassword(password);
    const now = new Date();
    const email = await this.database.$transaction(async (tx) => {
      const userId = await this.use(tx, token, 'reset_password');
      await tx.accountToken.updateMany({
        where: { userId, purpose: 'reset_password', usedAt: null },
        data: { usedAt: now },
      });
      const { emailVerifiedAt, email } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      await tx.user.update({
        where: { id: userId },
        // The link came by mail, so the address is theirs.
        data: { passwordHash, emailVerifiedAt: emailVerifiedAt ?? now, updatedAt: now },
      });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await recordAudit(tx, {
        actorUserId: userId,
        action: 'account.password_reset',
        resourceType: 'user',
        resourceId: userId,
      });
      return email;
    });
    this.inBackground(() =>
      this.email.send(
        letter({
          to: email,
          subject: 'Je wachtwoord is veranderd',
          heading: 'Je wachtwoord is veranderd',
          intro:
            'Vanaf nu log je in met je nieuwe wachtwoord. Op al je toestellen moet dat opnieuw.',
          action: 'Log in',
          link: `${this.appUrl}/inloggen`,
          closing: 'Was jij dat niet? Vraag dan meteen zelf een nieuw wachtwoord.',
        }),
      ),
    );
  }

  /** After making an account, and when somebody asks for the mail again. */
  askToConfirm(user: { id: string; email: string }): void {
    this.inBackground(async () => {
      const token = await this.createLink(this.database, user.id, 'confirm_email');
      await this.email.send(
        letter({
          to: user.email,
          subject: 'Is dit jouw e-mailadres?',
          heading: 'Is dit jouw e-mailadres?',
          intro:
            'Bevestig het even. Dan kunnen we je een seintje geven voor de krant sluit, en kun je altijd een nieuw wachtwoord vragen.',
          action: 'Ja, dit is mijn adres',
          link: this.link('bevestigen', token),
          closing: 'Maakte jij geen account? Dan hoef je niets te doen.',
        }),
      );
    });
  }

  confirm(token: string): Promise<void> {
    return this.database.$transaction(async (tx) => {
      const id = await this.use(tx, token, 'confirm_email');
      await tx.user.updateMany({
        where: { id, emailVerifiedAt: null },
        data: { emailVerifiedAt: new Date(), updatedAt: new Date() },
      });
    });
  }

  private get appUrl(): string {
    return this.env.APP_URL.replace(/\/$/, '');
  }

  /** Behind the `#`, so the token never reaches a log of a web server. */
  private link(path: string, token: string): string {
    return `${this.appUrl}/${path}#${token}`;
  }

  private async createLink(
    tx: Prisma.TransactionClient,
    userId: string,
    purpose: Purpose,
  ): Promise<string> {
    const token = createToken();
    await tx.accountToken.create({
      data: {
        userId,
        purpose,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + validFor[purpose]),
      },
    });
    return token;
  }

  private usable(token: string, purpose: Purpose): Prisma.AccountTokenWhereInput {
    return {
      tokenHash: hashToken(token),
      purpose,
      usedAt: null,
      expiresAt: { gt: new Date() },
      users: { status: 'active' },
    };
  }

  /** The condition and the update are one statement, so a link works once. */
  private async use(
    tx: Prisma.TransactionClient,
    token: string,
    purpose: Purpose,
  ): Promise<string> {
    const [used] = await tx.accountToken.updateManyAndReturn({
      where: this.usable(token, purpose),
      data: { usedAt: new Date() },
      select: { userId: true },
    });
    if (!used) throw invalid();
    return used.userId;
  }

  private inBackground(work: () => Promise<void>): void {
    work().catch((error: unknown) => {
      // The mail server's own words can repeat the address, so only the kind of error is logged.
      const name = error instanceof Error ? error.name : 'UnknownError';
      this.logger.warn(`A mail about an account was not sent (${name})`);
    });
  }
}
