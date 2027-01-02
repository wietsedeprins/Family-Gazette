import { Body, Controller, Get, HttpCode, Inject, Ip, Post } from '@nestjs/common';
import { type Company, type ContactRequest, contactRequestSchema } from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Public } from '../identity/auth.guard.js';
import { ContactService } from './contact.service.js';

// A care home shares one address.
const limit = { name: 'contact', max: 10, windowSeconds: 3_600 };

@Public()
@Controller()
export class ContactController {
  constructor(
    @Inject(ContactService) private readonly contact: ContactService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  @Get('company')
  company(): Company {
    return this.contact.company();
  }

  @Post('contact')
  @HttpCode(204)
  async ask(
    @Ip() ip: string,
    @Body(new ZodPipe(contactRequestSchema)) body: ContactRequest,
  ): Promise<void> {
    await this.limiter.consume(limit, ip);
    await this.contact.ask(body);
  }
}
