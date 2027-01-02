import type { ZodType } from 'zod';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number | undefined };

interface ApiRequest<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  accessToken?: string | undefined;
  /** The visitor's address, which the API needs to count attempts per visitor. */
  forwardedFor?: string | null;
  /** Names one intention, so that asking it twice does not do it twice. */
  idempotencyKey?: string | undefined;
  schema: ZodType<T>;
}

/** Calls the API from the web server; the browser itself never sees a token. */
export async function callApi<T>(path: string, request: ApiRequest<T>): Promise<ApiResult<T>> {
  const { method = 'GET', body, accessToken, forwardedFor, idempotencyKey, schema } = request;
  try {
    const response = await fetch(
      `${process.env.API_URL ?? 'http://localhost:3001'}/api/v1${path}`,
      {
        method,
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
        headers: {
          ...(body !== undefined && { 'content-type': 'application/json' }),
          ...(accessToken && { authorization: `Bearer ${accessToken}` }),
          ...(forwardedFor && { 'x-forwarded-for': forwardedFor }),
          ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      },
    );
    if (!response.ok) return { ok: false, status: response.status };
    const text = await response.text();
    const payload: unknown = text === '' ? undefined : JSON.parse(text);
    return { ok: true, data: schema.parse(payload) };
  } catch {
    return { ok: false, status: undefined };
  }
}
