import { createTransport } from 'nodemailer';

export interface EmailMessage {
  to: string;
  /** Who gets the answer, when that is not us. */
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}

/** Resolves once the message is accepted for delivery, and rejects otherwise. */
export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

/** Keeps mail in memory: the default in tests, and when nothing else is configured. */
export class MockEmailProvider implements EmailProvider {
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

export interface SmtpOptions {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}

/** Mailpit locally, any SMTP service in production. */
export class SmtpEmailProvider implements EmailProvider {
  private readonly transport;

  constructor(private readonly options: SmtpOptions) {
    const { host, port, user, password } = options;
    this.transport = createTransport({
      host,
      port,
      secure: port === 465,
      // A password must never cross the network unencrypted. Mailpit has neither.
      requireTLS: user !== '',
      ...(user && { auth: { user, pass: password } }),
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
  }

  async send(message: EmailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.options.from, ...message });
  }
}

/** The variables that `@fgos/config` checks. */
interface EmailVariables {
  EMAIL_PROVIDER: string;
  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_USER: string;
  SMTP_PASSWORD: string;
  SMTP_FROM: string;
}

export const createEmailProvider = (env: EmailVariables): EmailProvider =>
  env.EMAIL_PROVIDER === 'mock'
    ? new MockEmailProvider()
    : new SmtpEmailProvider({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        user: env.SMTP_USER,
        password: env.SMTP_PASSWORD,
        from: env.SMTP_FROM,
      });
