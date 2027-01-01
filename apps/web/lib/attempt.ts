import type { ApiResult } from './api';

/** Calling the server fails outright when the connection is gone. */
export const attempt = <T>(call: Promise<ApiResult<T>>): Promise<ApiResult<T>> =>
  call.catch(() => ({ ok: false, status: undefined }));
