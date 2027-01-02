import { type AuthResponse, authResponseSchema } from '@fgos/contracts';
import type { ZodType } from 'zod';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number | undefined };

/** Where the refresh token survives a restart: the keychain on a phone, a variable in tests. */
export interface TokenStore {
  load(): Promise<string | null>;
  save(token: string): Promise<void>;
  clear(): Promise<void>;
}

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Names one intention, so that asking it twice does not do it twice. */
  idempotencyKey?: string;
  schema: ZodType<T>;
}

/** Talks to the API and keeps the session alive. The access token only ever lives in memory. */
export class ApiClient {
  private accessToken: string | undefined;
  private refreshing: Promise<boolean> | undefined;

  constructor(
    private readonly baseUrl: string,
    private readonly store: TokenStore,
    private readonly onSignedOut: () => void,
  ) {}

  async hasSession(): Promise<boolean> {
    return (await this.store.load()) !== null;
  }

  async signIn(path: '/auth/login' | '/auth/register', body: unknown) {
    const result = await this.send(path, { method: 'POST', body, schema: authResponseSchema });
    if (result.ok) await this.keep(result.data);
    return result;
  }

  async signOut(): Promise<void> {
    // A fresh token makes sure that the API accepts the sign-out. Offline, the phone still forgets.
    if (await this.refresh()) await this.fetch('/auth/logout', { method: 'POST' });
    await this.forget();
  }

  /** Renews an expired session once, and then repeats the request. */
  async request<T>(path: string, options: RequestOptions<T>): Promise<ApiResult<T>> {
    if (!this.accessToken) await this.refresh();
    const first = await this.send(path, options);
    if (first.ok || first.status !== 401) return first;
    return (await this.refresh()) ? this.send(path, options) : first;
  }

  /** Screens that load together share one refresh. */
  private refresh(): Promise<boolean> {
    this.refreshing ??= this.renew().finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  private async renew(): Promise<boolean> {
    const refreshToken = await this.store.load();
    if (!refreshToken) return false;
    this.accessToken = undefined;
    const result = await this.send('/auth/refresh', {
      method: 'POST',
      body: { refreshToken },
      schema: authResponseSchema,
    });
    if (result.ok) await this.keep(result.data);
    // Only a refusal ends the session; being offline does not.
    else if (result.status === 401) await this.forget();
    return result.ok;
  }

  private async keep({ accessToken, refreshToken }: AuthResponse): Promise<void> {
    this.accessToken = accessToken;
    await this.store.save(refreshToken);
  }

  private async forget(): Promise<void> {
    this.accessToken = undefined;
    await this.store.clear();
    this.onSignedOut();
  }

  private async send<T>(path: string, options: RequestOptions<T>): Promise<ApiResult<T>> {
    const response = await this.fetch(path, options);
    if (!response?.ok) return { ok: false, status: response?.status };
    try {
      // Some answers have no body: nothing is left, or the work is done later.
      const text = await response.text();
      const payload: unknown = text ? JSON.parse(text) : undefined;
      return { ok: true, data: options.schema.parse(payload) };
    } catch {
      return { ok: false, status: undefined };
    }
  }

  private async fetch(
    path: string,
    {
      method = 'GET',
      body,
      idempotencyKey,
    }: { method?: string; body?: unknown; idempotencyKey?: string },
  ): Promise<Response | undefined> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 10_000);
    try {
      return await fetch(`${this.baseUrl}/api/v1${path}`, {
        method,
        signal: abort.signal,
        headers: {
          ...(body !== undefined && { 'content-type': 'application/json' }),
          ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
          ...(this.accessToken && { authorization: `Bearer ${this.accessToken}` }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }
}
