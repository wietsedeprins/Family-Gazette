import { z } from 'zod';
import { type Catalogue, readCatalogue } from './plans.js';

export { type Catalogue, defaultCatalogue } from './plans.js';

const LOCAL_SECRET_MARKER = 'change_me';

const secondsPerUnit = { s: 1, m: 60, h: 3_600, d: 86_400 } as const;

/** '15m' or '30d', converted to seconds. */
const duration = z
  .string()
  .regex(/^[1-9]\d{0,5}[smhd]$/)
  .transform(
    (text) =>
      Number(text.slice(0, -1)) * secondsPerUnit[text.slice(-1) as keyof typeof secondsPerUnit],
  );

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    APP_URL: z.url().default('http://localhost:3000'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.DATABASE_URL.includes(LOCAL_SECRET_MARKER)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'uses the local-only password in production',
      });
    }
  });

export type Env = z.infer<typeof schema>;

const storageSchema = z
  .object({
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
    // Where browsers and phones reach the storage, when that differs from the API and the worker.
    S3_PUBLIC_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    S3_REGION: z.string().min(1),
    S3_BUCKET: z.string().min(1),
    S3_ACCESS_KEY: z.string().min(1),
    S3_SECRET_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: z.stringbool().default(false),
  })
  .transform((env) => ({ ...env, S3_PUBLIC_ENDPOINT: env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT }));

export type StorageEnv = z.infer<typeof storageSchema>;

/** 'first,second' is the order in which providers are tried; 'none' turns the feature off. */
const providers = z
  .string()
  .transform((text) => (text === 'none' ? [] : text.split(',')))
  .pipe(z.array(z.enum(['mock'])));

const assistanceSchema = z.object({
  TRANSLATION_PROVIDER: providers.default(['mock']),
  AI_PROVIDER: providers.default(['mock']),
  // How long one call to a provider may take.
  ASSISTANCE_TIMEOUT: duration.default(20),
  // What translations and suggestions may cost per account and calendar month.
  ASSISTANCE_MONTHLY_BUDGET_CENTS: z.coerce.number().int().min(0).max(100_000).default(500),
});

const publicationSchema = z.object({
  // Who gets a new order, and whose sizes and margins the pages follow.
  PRINT_PROVIDER: z.enum(['mock', 'in_house', 'external']).default('mock'),
  // A Chromium of the system. Without it the one that `pnpm browser:install` downloads is used.
  PDF_BROWSER_PATH: z.string().min(1).optional(),
});

/** An empty line in `.env` means the same as no line. */
const filled = <T extends z.ZodType>(value: T) =>
  z.preprocess((text) => (text === '' ? undefined : text), value.optional());

/** The printing house outside, for as long as there is one. */
const printApiSchema = z
  .object({
    PRINT_API_URL: filled(z.url({ protocol: /^https?$/ })),
    PRINT_API_KEY: filled(z.string().min(16)),
    // Signs the messages in which the printer tells how far an order is.
    PRINT_WEBHOOK_SECRET: filled(z.string().min(32)),
  })
  .refine(
    ({ PRINT_API_URL, PRINT_API_KEY, PRINT_WEBHOOK_SECRET }) =>
      new Set([!PRINT_API_URL, !PRINT_API_KEY, !PRINT_WEBHOOK_SECRET]).size === 1,
    {
      path: ['PRINT_API_URL'],
      message: 'needs PRINT_API_KEY and PRINT_WEBHOOK_SECRET, and they need it',
    },
  );

const emailSchema = z.object({
  // mock keeps mail in memory; mailpit and smtp both speak SMTP.
  EMAIL_PROVIDER: z.enum(['mock', 'mailpit', 'smtp']).default('mock'),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  SMTP_FROM: z.string().min(1).default('no-reply@familygazette.local'),
});

const pushSchema = z.object({
  // Who brings notifications to phones. mock keeps them in memory; none sends nothing.
  PUSH_PROVIDER: z.enum(['mock', 'expo', 'none']).default('mock'),
  // Only when the Expo project asks for it.
  EXPO_ACCESS_TOKEN: filled(z.string().min(16)),
});

const billingSchema = z.object({
  PAYMENT_PROVIDER: z.enum(['mock', 'mollie']).default('mock'),
  MOLLIE_API_KEY: filled(z.string().regex(/^(test|live)_\w{20,}$/)),
  // Where Mollie tells that a payment changed. An address on this computer is not used for that.
  API_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3001'),
  // Codes of presents follow from it, so a new secret makes every code that is still out invalid.
  GIFT_CODE_SECRET: z.string().min(32).default('local_dev_gift_secret_change_me_32_chars'),
  // JSON with plans, prices and limits, instead of the ones in packages/config/src/plans.ts.
  PLANS_FILE: filled(z.string().min(1)),
  // Who sells. It is on every receipt.
  SELLER_NAME: z.string().min(1).default('Family Gazette'),
  SELLER_ADDRESS: z.string().default(''),
  SELLER_VAT_NUMBER: z.string().default(''),
  // Where questions from the contact page go, and withdrawals that a person has to look at.
  CONTACT_EMAIL: filled(z.email()),
});

const days = (fallback: number, min = 1) =>
  z.coerce.number().int().min(min).max(3_650).default(fallback);

/** How long things are kept. docs/PRIVACY.md explains each of them. */
const privacySchema = z.object({
  // Between asking to delete an account and doing it.
  ACCOUNT_DELETION_DAYS: days(30),
  // How long the file with somebody's own data can be fetched.
  DATA_EXPORT_DAYS: days(7),
  // What was deleted, and reports that were settled.
  RETENTION_DELETED_DAYS: days(30),
  RETENTION_SESSION_DAYS: days(30),
  RETENTION_INVITATION_DAYS: days(90),
  // What visitors did who agreed to be counted. A little over a year, to compare with the last one.
  RETENTION_STATISTICS_DAYS: days(400),
  // The audit log, support access and what providers of texts were asked.
  RETENTION_LOG_DAYS: days(730, 30),
});
export type PrivacyEnv = z.infer<typeof privacySchema>;

const observabilitySchema = z.object({
  // Who reads /metrics shows this as a bearer token. Without it there are no metrics.
  METRICS_TOKEN: filled(z.string().min(16)),
  // The worker answers /health, /ready and /metrics here. 0 turns that off.
  WORKER_PORT: z.coerce.number().int().min(0).max(65535).default(3002),
});

export type WorkerEnv = Env &
  PrivacyEnv &
  z.infer<typeof observabilitySchema> &
  StorageEnv &
  z.infer<typeof assistanceSchema> &
  z.infer<typeof publicationSchema> &
  z.infer<typeof printApiSchema> &
  z.infer<typeof emailSchema> &
  z.infer<typeof pushSchema> &
  z.infer<typeof billingSchema> & { catalogue: Catalogue };

const apiSchema = z.object({
  JWT_ACCESS_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: duration.default(15 * 60),
  REFRESH_TOKEN_TTL: duration.default(30 * 24 * 60 * 60),
  // Number of reverse proxies in front of the API. Rate limits count per client address.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  // On the contact page, with CONTACT_EMAIL and the SELLER_ values.
  CONTACT_PHONE: filled(z.string().max(40)),
});

export type ApiEnv = WorkerEnv & z.infer<typeof apiSchema>;

type Source = Record<string, string | undefined>;

/** Validates the environment once at start-up. Error text names variables, never their values. */
export function loadEnv(source: Source = process.env): Env {
  return parse(schema, source);
}

/** Adds the storage, mail, payments, the providers of texts, and what makes and prints pages. */
export function loadWorkerEnv(source: Source = process.env): WorkerEnv {
  const billing = parse(billingSchema, source);
  const env = {
    ...loadEnv(source),
    ...parse(storageSchema, source),
    ...parse(assistanceSchema, source),
    ...parse(publicationSchema, source),
    ...parse(printApiSchema, source),
    ...parse(emailSchema, source),
    ...parse(pushSchema, source),
    ...parse(privacySchema, source),
    ...parse(observabilitySchema, source),
    ...billing,
    catalogue: readCatalogue(billing.PLANS_FILE),
  };
  if (env.NODE_ENV === 'production' && env.S3_SECRET_KEY.includes(LOCAL_SECRET_MARKER)) {
    throw new Error('S3_SECRET_KEY: uses the local-only secret in production');
  }
  for (const name of ['TRANSLATION_PROVIDER', 'AI_PROVIDER'] as const) {
    if (env.NODE_ENV === 'production' && env[name].includes('mock')) {
      throw new Error(`${name}: mock makes no real texts; use none until there is a provider`);
    }
  }
  if (env.PRINT_PROVIDER === 'external' && !env.PRINT_API_URL) {
    throw new Error('PRINT_API_URL: is needed when PRINT_PROVIDER is external');
  }
  if (env.NODE_ENV === 'production' && env.PRINT_PROVIDER === 'mock') {
    throw new Error('PRINT_PROVIDER: mock prints nothing; use in_house or external');
  }
  if (env.NODE_ENV === 'production' && env.PRINT_API_URL?.startsWith('http:')) {
    throw new Error('PRINT_API_URL: must be https in production, because it receives addresses');
  }
  if (env.NODE_ENV === 'production' && env.EMAIL_PROVIDER !== 'smtp') {
    throw new Error('EMAIL_PROVIDER: must be smtp in production, or no mail arrives');
  }
  if (env.NODE_ENV === 'production' && env.PUSH_PROVIDER === 'mock') {
    throw new Error(
      'PUSH_PROVIDER: mock reaches no phone; use expo, or none until there is an app',
    );
  }
  if (env.PAYMENT_PROVIDER === 'mollie' && !env.MOLLIE_API_KEY) {
    throw new Error('MOLLIE_API_KEY: is needed when PAYMENT_PROVIDER is mollie');
  }
  if (env.NODE_ENV === 'production') {
    if (env.METRICS_TOKEN?.includes(LOCAL_SECRET_MARKER)) {
      throw new Error('METRICS_TOKEN: uses the local-only secret in production');
    }
    if (env.PAYMENT_PROVIDER === 'mock') {
      throw new Error('PAYMENT_PROVIDER: mock takes no money; use mollie');
    }
    if (env.GIFT_CODE_SECRET.includes(LOCAL_SECRET_MARKER)) {
      throw new Error('GIFT_CODE_SECRET: uses the local-only secret in production');
    }
    if (!env.API_URL.startsWith('https:')) {
      throw new Error('API_URL: must be https in production, because Mollie calls it');
    }
    if (!env.SELLER_ADDRESS || !env.SELLER_VAT_NUMBER) {
      throw new Error('SELLER_ADDRESS: receipts need it in production, with SELLER_VAT_NUMBER');
    }
    if (!env.CONTACT_EMAIL) {
      throw new Error('CONTACT_EMAIL: is needed in production, or nobody reads the questions');
    }
  }
  return env;
}

/** Adds what only the API needs, so the worker never has to hold the signing secret. */
export function loadApiEnv(source: Source = process.env): ApiEnv {
  const env = { ...loadWorkerEnv(source), ...parse(apiSchema, source) };
  if (env.NODE_ENV === 'production' && env.JWT_ACCESS_SECRET.includes(LOCAL_SECRET_MARKER)) {
    throw new Error('JWT_ACCESS_SECRET: uses the local-only secret in production');
  }
  return env;
}

function parse<T>(validator: z.ZodType<T>, source: Source): T {
  const result = validator.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
