import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import { type Company, type ContactRequest, contactTopicLabels } from '@fgos/contracts';
import { type EmailProvider, question } from '@fgos/integrations';
import { EMAIL, ENV } from '../infrastructure.js';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(
    @Inject(EMAIL) private readonly email: EmailProvider,
    @Inject(ENV)
    private readonly env: Pick<
      ApiEnv,
      | 'CONTACT_EMAIL'
      | 'CONTACT_PHONE'
      | 'SMTP_FROM'
      | 'SELLER_NAME'
      | 'SELLER_ADDRESS'
      | 'SELLER_VAT_NUMBER'
    >,
  ) {}

  company(): Company {
    const { env } = this;
    return {
      // The name has a default, which says nothing about a company as long as there is no address.
      name: env.SELLER_ADDRESS ? env.SELLER_NAME : null,
      address: env.SELLER_ADDRESS || null,
      email: env.CONTACT_EMAIL ?? null,
      phone: env.CONTACT_PHONE ?? null,
      vatNumber: env.SELLER_VAT_NUMBER || null,
    };
  }

  /**
   * The mail is the only copy. Somebody waits for it, so that a question never gets lost after we
   * said thank you.
   */
  async ask({ topic, name, email, message }: ContactRequest): Promise<void> {
    try {
      await this.email.send(
        question({
          to: this.env.CONTACT_EMAIL ?? this.env.SMTP_FROM,
          topic: contactTopicLabels[topic],
          name,
          email,
          message,
        }),
      );
    } catch (error) {
      // The mail server's own words can repeat the address, so only the kind of error is logged.
      const kind = error instanceof Error ? error.name : 'UnknownError';
      this.logger.warn(`A question from the contact page was not sent (${kind})`);
      throw new HttpException('Try again later.', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }
}
