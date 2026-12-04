import { ApiClient } from '../api/client';
import { ApiError, SessionLostError, toApiError } from '../api/errors';
import { createMemoryTokenStorage } from '../api/storage';
import type { FetchLike } from '../api/client';
import type { Tokens } from '../api/types';

const BASE = 'https://api.example.edu';

function tokens(overrides: Partial<Tokens> = {}): Tokens {
  const now = Date.now();
  return {
    accessToken: 'access-1',
    tokenType: 'Bearer',
    expiresAt: new Date(now + 300_000).toISOString(),
    refreshToken: 'refresh-1',
    refreshExpiresAt: new Date(now + 604_800_000).toISOString(),
    sessionId: '00000000-0000-4000-8000-000000000001',
    challengeToken: null,
    challengeExpiresAt: null,
    mfaRequired: false,
    enrollmentRequired: false,
    ...overrides,
  };
}

function response(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  } as Response;
}

type Call = { url: string; init: RequestInit };

function headersOf(call: Call): Record<string, string> {
  return call.init.headers as Record<string, string>;
}

function clientWith(handler: (call: Call, index: number) => Response, initialRefresh: string | null = null) {
  const storage = createMemoryTokenStorage(initialRefresh);
  const calls: Call[] = [];
  const fetchImpl = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return handler(call, calls.length - 1);
  });
  const onSessionLost = jest.fn();
  const client = new ApiClient({
    baseUrl: BASE,
    storage,
    fetchImpl: fetchImpl as unknown as FetchLike,
    onSessionLost,
  });
  return { client, storage, calls, onSessionLost, fetchImpl };
}

describe('ApiClient', () => {
  it('sends unauthenticated login JSON and stores only the refresh token', async () => {
    const { client, storage, calls } = clientWith(() => response(200, tokens()));

    const result = await client.login({ email: 'user@example.edu', password: 'secret' });
    expect(calls[0].url).toBe(`${BASE}/api/v1/auth/login`);
    expect(calls[0].init.method).toBe('POST');
    expect(headersOf(calls[0])['Content-Type']).toBe('application/json');
    expect(headersOf(calls[0])).not.toHaveProperty('Authorization');

    await client.adoptSession(result);
    expect(await storage.readRefreshToken()).toBe('refresh-1');
    expect(client.hasAccessToken).toBe(true);
  });

  it('refreshes once on 401, persists the rotated token and retries with the new access', async () => {
    const { client, storage, calls } = clientWith((_call, index) => {
      if (index === 0) return response(401, { status: 401, code: 'TOKEN_EXPIRED', message: 'expired' });
      if (index === 1) return response(200, tokens({ accessToken: 'access-2', refreshToken: 'refresh-2' }));
      return response(200, []);
    });
    await client.adoptSession(tokens({ refreshToken: 'refresh-1' }));

    const subjects = await client.request<unknown[]>('subjects');

    expect(subjects).toEqual([]);
    expect(calls.map((call) => call.url)).toEqual([
      `${BASE}/api/v1/subjects`,
      `${BASE}/api/v1/auth/refresh`,
      `${BASE}/api/v1/subjects`,
    ]);
    expect(headersOf(calls[1])).not.toHaveProperty('Authorization');
    expect(headersOf(calls[2]).Authorization).toBe('Bearer access-2');
    expect(await storage.readRefreshToken()).toBe('refresh-2');
  });

  it('shares one in-flight renewal between concurrent callers', async () => {
    const { client, calls } = clientWith((call) => {
      if (call.url.endsWith('/auth/refresh')) {
        return response(200, tokens({ accessToken: 'fresh', refreshToken: 'rotated' }));
      }
      return response(200, []);
    });
    await client.adoptSession(tokens({ expiresAt: new Date(Date.now() - 60_000).toISOString() }));

    await Promise.all([client.request('subjects'), client.request('subjects'), client.request('subjects')]);

    expect(calls.filter((call) => call.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('drops the session and notifies when refresh is rejected', async () => {
    const { client, storage, onSessionLost } = clientWith(
      () => response(401, { status: 401, code: 'REFRESH_REUSED', message: 'reused' }),
      'stolen-refresh',
    );

    await expect(client.restoreSession()).rejects.toBeInstanceOf(SessionLostError);
    await expect(client.request('subjects')).rejects.toThrow(/sesión venció/i);
    expect(await storage.readRefreshToken()).toBeNull();
    expect(onSessionLost).toHaveBeenCalled();
    expect(client.hasAccessToken).toBe(false);
  });

  it('does not use a new access token when the rotated refresh could not be saved', async () => {
    const storage = createMemoryTokenStorage('old-refresh');
    storage.saveRefreshToken = jest.fn(async () => {
      throw new Error('keystore unavailable');
    });
    const clear = jest.spyOn(storage, 'clearRefreshToken');
    const onSessionLost = jest.fn();
    const client = new ApiClient({ baseUrl: BASE, storage, onSessionLost });

    await expect(client.adoptSession(tokens())).rejects.toMatchObject({ reason: 'storage' });
    expect(client.hasAccessToken).toBe(false);
    expect(clear).toHaveBeenCalled();
    expect(onSessionLost).toHaveBeenCalledTimes(1);
  });

  it('switches backend and drops the session tied to the previous origin', async () => {
    const { client, storage, calls } = clientWith(() => response(200, []));
    await client.adoptSession(tokens());
    expect(client.hasAccessToken).toBe(true);

    const next = await client.setBaseUrl('https://api.nueva.edu/');

    expect(next).toBe('https://api.nueva.edu');
    expect(client.endpoint).toBe('https://api.nueva.edu');
    expect(client.hasAccessToken).toBe(false);
    expect(await storage.readRefreshToken()).toBeNull();

    await client.request('subjects');
    expect(calls[calls.length - 1].url).toBe('https://api.nueva.edu/api/v1/subjects');
    await expect(client.setBaseUrl('http://otra.edu')).rejects.toThrow(/HTTP/);
  });

  it('reports remote revocation honestly and always clears local state', async () => {
    const success = clientWith(() => response(200, { message: 'ok' }));
    await success.client.adoptSession(tokens());
    expect(await success.client.logout()).toEqual({ revoked: true });
    expect(await success.storage.readRefreshToken()).toBeNull();

    const offline = clientWith(() => {
      throw new Error('offline');
    });
    await offline.client.adoptSession(tokens());
    expect(await offline.client.logout()).toEqual({ revoked: false });
    expect(await offline.storage.readRefreshToken()).toBeNull();
  });
});

describe('error mapping', () => {
  it('keeps the server code and field errors for form display', () => {
    const error = toApiError(400, {
      timestamp: '2026-11-23T00:00:00Z',
      status: 400,
      code: 'VALIDATION',
      message: 'Revisa los campos',
      fields: { name: 'no debe estar vacío' },
    });
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('VALIDATION');
    expect(error.fields.name).toBe('no debe estar vacío');
    expect(error.requiresLogin).toBe(false);
  });

  it('uses a safe fallback for malformed bodies', () => {
    const error = toApiError(503, '<html>gateway</html>');
    expect(error.code).toBe('UNEXPECTED_RESPONSE');
    expect(error.message).toMatch(/no está disponible/);
    expect(toApiError(401, {}).requiresLogin).toBe(true);
  });
});
