import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type { EmailMessage, EmailProvider } from '@fgos/integrations';
import { EMAIL, ENV } from '../infrastructure.js';

@Injectable()
export class InvitationMailer {
  private readonly logger = new Logger(InvitationMailer.name);

  constructor(
    @Inject(EMAIL) private readonly email: EmailProvider,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'APP_URL'>,
  ) {}

  /** The page on the website where this invitation is answered. */
  link(path: string, token: string): string {
    return `${this.env.APP_URL.replace(/\/$/, '')}/${path}/${token}`;
  }

  /** Says whether the mail server took it. Call this after the commit: a slow mail server must not
   * hold a transaction open. */
  async send(invitationId: string, message: EmailMessage): Promise<boolean> {
    try {
      await this.email.send(message);
      return true;
    } catch (error) {
      // The mail server's own words can repeat the address, so only the kind of error is logged.
      const name = error instanceof Error ? error.name : 'UnknownError';
      this.logger.warn(`Invitation ${invitationId} was not e-mailed (${name})`);
      return false;
    }
  }
}
