/**
 * Small typed client for nexhand-api.
 *
 * - Sends the access token when a session exists.
 * - On a 401 it refreshes once and retries the request once. Refresh tokens
 *   rotate (the old one stops working), so the new pair is persisted before
 *   retrying, and concurrent 401s share a single in-flight refresh.
 * - If the refresh fails the session is cleared and `onExpired` is called.
 */
import { API_URL } from './config';
import { type Session, writeSession } from './storage';
import type { Problem, TokenResponse } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail?: string;
  /** Seconds until a retry makes sense (rate limits), when the API says so. */
  readonly retryAfter?: number;
  /** `band_upgrade_required` only (may be missing on older API builds). */
  readonly band?: string;
  readonly amountRwf?: number;
  /** `wrong_code` only. */
  readonly triesLeft?: number;
  /** `wrong_code` (when it locks) and `code_locked`. */
  readonly lockedUntil?: string;

  constructor(status: number, problem: Problem) {
    super(problem.detail ?? problem.title ?? `Request failed (${status})`);
    this.name = 'ApiError';
    this.status = status;
    this.code = problem.code ?? (status === 0 ? 'network_error' : 'internal');
    this.detail = problem.detail;
    this.retryAfter = problem.retry_after ?? undefined;
    this.band = problem.band ?? undefined;
    this.amountRwf = problem.amount_rwf ?? undefined;
    this.triesLeft = problem.tries_left ?? undefined;
    this.lockedUntil = problem.locked_until ?? undefined;
  }
}

let session: Session | null = null;
let onExpired: (() => void) | null = null;
let refreshing: Promise<boolean> | null = null;

/** Set (or clear) the session used for requests. Persists it. */
export async function setSession(next: Session | null, expired?: () => void): Promise<void> {
  session = next;
  if (expired) onExpired = expired;
  await writeSession(next);
}

/** Load a session from storage without writing it back. */
export function restoreSession(stored: Session, expired: () => void): void {
  session = stored;
  onExpired = expired;
}

export function currentSession(): Session | null {
  return session;
}

type Options = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Send the bearer token and refresh on 401. Default true. */
  auth?: boolean;
  /** Extra request headers (e.g. `Idempotency-Key`). */
  headers?: Record<string, string>;
};

async function send(
  path: string,
  { method = 'GET', body, auth = true, headers: extra }: Options
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json', ...extra };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && session) headers.Authorization = `Bearer ${session.accessToken}`;
  try {
    return await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { title: 'Network error', detail: `Cannot reach the API at ${API_URL}.` });
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = { title: text.slice(0, 200) };
  }
  if (!res.ok) throw new ApiError(res.status, (data as Problem | undefined) ?? {});
  return data as T;
}

async function refreshSession(): Promise<boolean> {
  const current = session;
  if (!current) return false;
  try {
    const res = await send('/v1/auth/refresh', {
      method: 'POST',
      body: { refresh_token: current.refreshToken },
      auth: false,
    });
    if (!res.ok) return false;
    const tokens = (await res.json()) as TokenResponse;
    await setSession({ accessToken: tokens.access_token, refreshToken: tokens.refresh_token });
    return true;
  } catch {
    return false;
  }
}

/** One refresh at a time; everyone waiting gets the same result. */
function refreshOnce(): Promise<boolean> {
  if (!refreshing) {
    refreshing = refreshSession().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const auth = options.auth ?? true;
  const tokenUsed = session?.accessToken;
  let res = await send(path, options);

  if (res.status === 401 && auth && session) {
    // Another request may already have refreshed while this one was in flight.
    const ok = session.accessToken !== tokenUsed ? true : await refreshOnce();
    if (ok) {
      res = await send(path, options);
    } else {
      await setSession(null);
      onExpired?.();
    }
  }
  return parse<T>(res);
}

export const api = {
  get: <T>(path: string, opts?: Omit<Options, 'method' | 'body'>) =>
    request<T>(path, { ...opts, method: 'GET' }),
  post: <T>(path: string, body?: unknown, opts?: Omit<Options, 'method' | 'body'>) =>
    request<T>(path, { ...opts, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown, opts?: Omit<Options, 'method' | 'body'>) =>
    request<T>(path, { ...opts, method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown, opts?: Omit<Options, 'method' | 'body'>) =>
    request<T>(path, { ...opts, method: 'PUT', body }),
  delete: <T>(path: string, opts?: Omit<Options, 'method' | 'body'>) =>
    request<T>(path, { ...opts, method: 'DELETE' }),
};

/** True when `error` is an API problem with this `code`. */
export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}
