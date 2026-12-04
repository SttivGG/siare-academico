/**
 * Runtime API endpoint.
 *
 * The APK ships `EXPO_PUBLIC_API_URL` as a default, but the team hands the
 * build to other devices. `docs/ONBOARDING_MOBILE.md` defines the public API
 * URL as the only distributable configuration, so it can be entered on the
 * device and persisted in SecureStore without rebuilding the app.
 *
 * Changing the origin invalidates the session: refresh and access tokens are
 * meaningless for a different backend. `ApiClient.setBaseUrl` drops them and
 * listeners clear the React session state.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { api, secureEndpointStorage, type EndpointStorage } from '@/lib/api';
import { API, parseApiUrl } from '@/lib/config';

export type EndpointSource = 'bundled' | 'stored';

type Deferred = { promise: Promise<void>; resolve: () => void };

function deferred(): Deferred {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export type EndpointValue = {
  apiUrl: string;
  source: EndpointSource;
  /** Resolves after the persisted endpoint (if any) has been applied to `api`. */
  ready: Promise<void>;
  setApiUrl: (raw: string) => Promise<void>;
  resetApiUrl: () => Promise<void>;
};

const EndpointContext = createContext<EndpointValue | null>(null);
const listeners = new Set<() => void>();

/** Lets the session provider drop its user state when the backend changes. */
export function onEndpointChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

export function EndpointProvider({
  children,
  storage = secureEndpointStorage,
}: {
  children: ReactNode;
  storage?: EndpointStorage;
}) {
  const [apiUrl, setApiUrlState] = useState<string>(API.baseUrl);
  const [source, setSource] = useState<EndpointSource>('bundled');
  const [ready] = useState<Deferred>(() => deferred());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await storage.readApiUrl();
        if (stored && !cancelled) {
          const config = parseApiUrl(stored);
          await api.setBaseUrl(config.baseUrl);
          if (!cancelled) {
            setApiUrlState(config.baseUrl);
            setSource('stored');
          }
        }
      } catch {
        // A corrupt stored value must not brick the app: the bundled default wins.
        await storage.clearApiUrl().catch(() => undefined);
      } finally {
        if (!cancelled) ready.resolve();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storage, ready]);

  const setApiUrl = useCallback(
    async (raw: string) => {
      const { baseUrl } = parseApiUrl(raw);
      await storage.saveApiUrl(baseUrl);
      await api.setBaseUrl(baseUrl);
      setApiUrlState(baseUrl);
      setSource('stored');
      notify();
    },
    [storage],
  );

  const resetApiUrl = useCallback(async () => {
    await storage.clearApiUrl();
    await api.setBaseUrl(API.baseUrl);
    setApiUrlState(API.baseUrl);
    setSource('bundled');
    notify();
  }, [storage]);

  const value = useMemo<EndpointValue>(
    () => ({ apiUrl, source, ready: ready.promise, setApiUrl, resetApiUrl }),
    [apiUrl, source, ready, setApiUrl, resetApiUrl],
  );

  return <EndpointContext.Provider value={value}>{children}</EndpointContext.Provider>;
}

export function useEndpoint(): EndpointValue {
  const value = useContext(EndpointContext);
  if (!value) throw new Error('useEndpoint debe usarse dentro de EndpointProvider.');
  return value;
}
