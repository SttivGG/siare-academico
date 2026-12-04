/**
 * SIARE HTTP client for React Native.
 *
 * Design rules taken from docs/CONTRATO_API_MOBILE.md:
 *  - Bearer only. No BFF, no cookies, no CSRF headers.
 *  - The refresh token is single-use and rotates on every exchange, so only one
 *    refresh may be in flight per session (`refreshInFlight`).
 *  - The rotated refresh token is persisted BEFORE the new access token is used.
 *    If persisting fails, the session is dropped instead of retried: the old
 *    token may already be consumed and retrying would revoke the session family.
 *  - A 401 triggers at most one refresh and one retry. Never a loop.
 */

import { API, parseApiUrl } from '../config';
import { ApiError, NetworkError, SessionLostError, toApiError } from './errors';
import type { LoginInput, RegisterInput, Tokens, User } from './types';
import { isSession } from './types';
import type { TokenStorage } from './storage';

export type FetchLike = typeof fetch;

export type ApiClientOptions = {
  baseUrl?: string;
  storage: TokenStorage;
  fetchImpl?: FetchLike;
  /** Called once when the session cannot be recovered. */
  onSessionLost?: (error: SessionLostError) => void;
  timeoutMs?: number;
};

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Plain object → JSON. FormData → multipart (Content-Type is left to the platform). */
  body?: unknown;
  /** Defaults to true; set false for `auth/*` routes. */
  auth?: boolean;
  headers?: Record<string, string>;
  timeoutMs?: number;
};

type FetchInit = NonNullable<Parameters<FetchLike>[1]>;

const DEFAULT_TIMEOUT_MS = 10_000;

export class ApiClient {
  private baseUrl: string;
  private readonly storage: TokenStorage;
  private readonly fetchImpl: FetchLike;
  private readonly usesCustomFetch: boolean;
  private readonly timeoutMs: number;
  private readonly onSessionLost?: (error: SessionLostError) => void;

  private access: { token: string; expiresAtMs: number } | null = null;
  private refreshInFlight: Promise<void> | null = null;

  constructor(options: ApiClientOptions) {
    this.baseUrl = parseApiUrl(options.baseUrl ?? API.baseUrl).baseUrl;
    this.storage = options.storage;
    this.usesCustomFetch = Boolean(options.fetchImpl);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.onSessionLost = options.onSessionLost;
  }

  /** Current origin, which may have been changed from the in-app settings. */
  get endpoint(): string {
    return this.baseUrl;
  }

  get hasAccessToken(): boolean {
    return this.access !== null;
  }

  get accessTokenExpiresAt(): number | null {
    return this.access?.expiresAtMs ?? null;
  }

  /** Reads the protected credential and renews it. Returns false when there is none. */
  async restoreSession(): Promise<boolean> {
    const refreshToken = await this.storage.readRefreshToken();
    if (!refreshToken) return false;
    await this.refreshOnce();
    return true;
  }

  async login(input: LoginInput): Promise<Tokens> {
    return this.request<Tokens>('auth/login', { method: 'POST', body: input, auth: false });
  }

  async register(input: RegisterInput): Promise<User> {
    return this.request<User>('auth/register', { method: 'POST', body: input, auth: false });
  }

  /** Persists a verified session (login, MFA, refresh). */
  async adoptSession(tokens: Tokens): Promise<void> {
    if (!isSession(tokens)) throw new ApiError(502, 'UPSTREAM_ERROR', 'La sesión recibida no es válida.');
    await this.commit(tokens);
  }

  /**
   * Revokes the session on the server and clears local state.
   * `revoked` is false when the backend could not be reached: the caller must
   * communicate that remote revocation was not confirmed.
   */
  async logout(): Promise<{ revoked: boolean }> {
    let revoked = false;
    try {
      await this.request('auth/logout', { method: 'POST' });
      revoked = true;
    } catch {
      revoked = false;
    } finally {
      await this.reset();
    }
    return { revoked };
  }

  clearLocalSession(): Promise<void> {
    return this.reset();
  }

  /**
   * Points the single client at another backend. Tokens belong to the previous
   * origin, so they are dropped and any pending renewal is awaited first:
   * letting it commit afterwards would store a credential for the wrong host.
   */
  async setBaseUrl(raw: string): Promise<string> {
    const { baseUrl } = parseApiUrl(raw);
    if (this.refreshInFlight) await this.refreshInFlight.catch(() => undefined);
    this.baseUrl = baseUrl;
    await this.reset();
    return baseUrl;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const auth = options.auth ?? true;

    if (auth && this.access && this.isAccessExpired()) {
      await this.refreshOnce();
    }

    const response = await this.send(path, options, auth);

    if (response.status === 401 && auth) {
      await this.refreshOnce();
      const retry = await this.send(path, options, auth);
      return this.read<T>(retry);
    }

    return this.read<T>(response);
  }

  private isAccessExpired(): boolean {
    // 5s margin absorbs clock skew between device and server.
    return this.access !== null && this.access.expiresAtMs - 5_000 <= Date.now();
  }

  private async send(path: string, options: RequestOptions, auth: boolean): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
    const init: FetchInit = { method: options.method ?? 'GET', headers };

    const isFormData =
      options.body != null &&
      (options.body instanceof FormData ||
        typeof (options.body as { append?: unknown }).append === 'function');

    if (isFormData) {
      delete headers['Content-Type'];
      init.body = options.body as unknown as FetchInit['body'];
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }

    if (auth && this.access) headers.Authorization = `Bearer ${this.access.token}`;

    const url = `${this.baseUrl}/api/v1/${path}`;
    const timeoutMs = options.timeoutMs ?? this.timeoutMs;

    if (!this.usesCustomFetch && isFormData && typeof XMLHttpRequest !== 'undefined') {
      return this.sendMultipartXhr(url, options.method ?? 'POST', headers, options.body as FormData, timeoutMs);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    init.signal = controller.signal;

    try {
      return await this.fetchImpl(url, init);
    } catch (cause) {
      if (controller.signal.aborted) throw new NetworkError('SIARE tardó demasiado en responder. Inténtalo de nuevo.');
      console.warn('[ApiClient] Network error on fetch:', url, cause);
      throw new NetworkError();
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Uses XMLHttpRequest for multipart/form-data in React Native so OkHttp/NetworkingModule
   * streams `{ uri, name, type }` file descriptors reliably without `whatwg-fetch` bugs.
   */
  private sendMultipartXhr(
    url: string,
    method: string,
    headers: Record<string, string>,
    body: FormData,
    timeoutMs: number,
  ): Promise<Response> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      xhr.timeout = timeoutMs;

      for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() !== 'content-type') {
          xhr.setRequestHeader(key, value);
        }
      }

      xhr.onload = () => {
        const status = xhr.status || 0;
        const responseText = typeof xhr.responseText === 'string' ? xhr.responseText : '';
        resolve({
          ok: status >= 200 && status < 300,
          status,
          text: async () => responseText,
          json: async () => (responseText ? JSON.parse(responseText) : null),
        } as Response);
      };

      xhr.ontimeout = () => {
        reject(new NetworkError('SIARE tardó demasiado en responder. Inténtalo de nuevo.'));
      };

      xhr.onerror = () => {
        console.warn('[ApiClient] Network error on XHR multipart:', url, xhr.status);
        reject(new NetworkError());
      };

      xhr.send(body as unknown as Document);
    });
  }

  private async read<T>(response: Response): Promise<T> {
    let payload: unknown = null;
    const text = await response.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }
    if (!response.ok) throw toApiError(response.status, payload);
    return payload as T;
  }

  /** Single-flight wrapper: concurrent callers await the same renewal. */
  private refreshOnce(): Promise<void> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const attempt: Promise<void> = this.performRefresh().finally(() => {
      if (this.refreshInFlight === attempt) this.refreshInFlight = null;
    });
    this.refreshInFlight = attempt;
    return attempt;
  }

  private async performRefresh(): Promise<void> {
    const refreshToken = await this.storage.readRefreshToken();
    if (!refreshToken) throw await this.forget('missing');

    // `auth: false` is essential: a refresh must never trigger a second refresh.
    const response = await this.send('auth/refresh', { method: 'POST', body: { refreshToken }, auth: false }, false);

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      throw await this.forget(response.status === 401 ? 'rejected' : 'missing');
    }

    const tokens = payload as Tokens;
    if (!isSession(tokens)) throw await this.forget('rejected');
    await this.commit(tokens);
  }

  private async commit(tokens: Tokens & { accessToken: string; refreshToken: string; expiresAt: string }): Promise<void> {
    // Order matters: persist the rotated credential first. Using the new access
    // token while the new refresh token is unsaved would lose the session on
    // restart and leave a consumed token behind.
    try {
      await this.storage.saveRefreshToken(tokens.refreshToken);
    } catch {
      this.access = null;
      await this.storage.clearRefreshToken().catch(() => undefined);
      const lost = new SessionLostError('storage');
      this.onSessionLost?.(lost);
      throw lost;
    }

    const expiresAtMs = Date.parse(tokens.expiresAt);
    this.access = {
      token: tokens.accessToken,
      expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : Date.now(),
    };
  }

  private async reset(): Promise<void> {
    this.access = null;
    await this.storage.clearRefreshToken().catch(() => undefined);
  }

  private async forget(reason: 'missing' | 'rejected' | 'expired'): Promise<SessionLostError> {
    await this.reset();
    const lost = new SessionLostError(reason);
    this.onSessionLost?.(lost);
    return lost;
  }
}
