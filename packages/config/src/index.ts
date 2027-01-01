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

const apiSchema = z.object({
  JWT_ACCESS_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: duration.default(15 * 60),
  REFRESH_TOKEN_TTL: duration.default(30 * 24 * 60 * 60),
  // Number of reverse proxies in front of the API. Rate limits count per client address.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  // mock keeps mail in memory; mailpit and smtp both speak SMTP.
  EMAIL_PROVIDER: z.enum(['mock', 'mailpit', 'smtp']).default('mock'),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  SMTP_FROM: z.string().min(1).default('no-reply@familygazette.local'),
});

export type ApiEnv = Env & z.infer<typeof apiSchema>;

type Source = Record<string, string | undefined>;

/** Validates the environment once at start-up. Error text names variables, never their values. */
export function loadEnv(source: Source = process.env): Env {
  return parse(schema, source);
}

/** Adds what only the API needs, so the worker never has to hold the signing secret. */
export function loadApiEnv(source: Source = process.env): ApiEnv {
  const env = { ...loadEnv(source), ...parse(apiSchema, source) };
  if (env.NODE_ENV === 'production' && env.JWT_ACCESS_SECRET.includes(LOCAL_SECRET_MARKER)) {
    throw new Error('JWT_ACCESS_SECRET: uses the local-only secret in production');
  }
  if (env.NODE_ENV === 'production' && env.EMAIL_PROVIDER !== 'smtp') {
    throw new Error('EMAIL_PROVIDER: must be smtp in production, or no invitation arrives');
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
