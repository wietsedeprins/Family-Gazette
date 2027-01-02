import { z } from 'zod';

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

export type WorkerEnv = Env &
  StorageEnv &
  z.infer<typeof assistanceSchema> &
  z.infer<typeof publicationSchema> &
  z.infer<typeof printApiSchema> &
  z.infer<typeof emailSchema>;

/** 'default=10,plus=30': photos per message for each plan code. */
const imageLimits = z
  .string()
  .regex(/^[\w-]+=\d{1,3}(,[\w-]+=\d{1,3})*$/)
  .transform(
    (text) =>
      new Map(
        text.split(',').map((pair): [string, number] => {
          const [plan = '', limit] = pair.split('=');
          return [plan, Number(limit)];
        }),
      ),
  )
  .refine((limits) => limits.has('default'), 'needs a value for default')
  .refine((limits) => [...limits.values()].every((limit) => limit <= 100), 'allows at most 100');

const apiSchema = z.object({
  JWT_ACCESS_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: duration.default(15 * 60),
  REFRESH_TOKEN_TTL: duration.default(30 * 24 * 60 * 60),
  // Number of reverse proxies in front of the API. Rate limits count per client address.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  IMAGES_PER_MESSAGE: imageLimits.default(new Map([['default', 10]])),
});

export type ApiEnv = WorkerEnv & z.infer<typeof apiSchema>;

type Source = Record<string, string | undefined>;

/** Validates the environment once at start-up. Error text names variables, never their values. */
export function loadEnv(source: Source = process.env): Env {
  return parse(schema, source);
}

/** Adds the file storage, mail, the providers of texts, and what makes and prints the pages. */
export function loadWorkerEnv(source: Source = process.env): WorkerEnv {
  const env = {
    ...loadEnv(source),
    ...parse(storageSchema, source),
    ...parse(assistanceSchema, source),
    ...parse(publicationSchema, source),
    ...parse(printApiSchema, source),
    ...parse(emailSchema, source),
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
