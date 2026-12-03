/**
 * Session state shared by every screen.
 *
 * The provider owns the only mutable copy of the authenticated user. Screens
 * never read tokens: `api` keeps the access token in memory and the refresh
 * token in SecureStore, so a screen cannot accidentally leak one.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  ApiError,
  api,
  isMfaChallenge,
  isSession,
  onSessionLost,
  type Identity,
  type MfaChallenge,
  type MfaConfirmation,
  type MfaEnrollment,
  type Tokens,
  type User,
} from '@/lib/api';
import { onEndpointChange, useEndpoint } from '@/lib/endpoint';

export type SessionStatus = 'loading' | 'anonymous' | 'authenticated';

export type SignInResult = { kind: 'session' } | { kind: 'mfa'; challenge: MfaChallenge };

type SessionValue = {
  status: SessionStatus;
  user: User | null;
  identity: Identity | null;
  challenge: MfaChallenge | null;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  verifyMfa: (code: string) => Promise<void>;
  enrollMfa: () => Promise<MfaEnrollment>;
  confirmMfaEnrollment: (code: string) => Promise<string[]>;
  recoverMfa: (code: string) => Promise<void>;
  cancelMfa: () => void;
  signOut: () => Promise<{ revoked: boolean }>;
  restore: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const { ready: endpointReady } = useEndpoint();
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const loadProfile = useCallback(async () => {
    const [profile, current] = await Promise.all([
      api.request<User>('users/me'),
      api.request<Identity>('users/me/identity'),
    ]);
    if (!alive.current) return;
    setUser(profile);
    setIdentity(current);
    setStatus('authenticated');
  }, []);

  const restore = useCallback(async () => {
    try {
      // The provider applies a stored endpoint asynchronously. Restoring before
      // that finishes would exchange a token against the bundled default host.
      await endpointReady;
      const recovered = await api.restoreSession();
      if (!recovered) {
        if (alive.current) setStatus('anonymous');
        return;
      }
      await loadProfile();
    } catch {
      if (alive.current) {
        setUser(null);
        setIdentity(null);
        setStatus('anonymous');
      }
    }
  }, [loadProfile, endpointReady]);

  useEffect(() => {
    // Restoring a session reads SecureStore and the API (external systems);
    // every state update in `restore` happens after an `await`. The lint rule
    // cannot see that boundary, so this one call is explicitly allowed.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void restore();
  }, [restore]);

  useEffect(
    () =>
      onSessionLost(() => {
        if (!alive.current) return;
        setUser(null);
        setIdentity(null);
        setChallenge(null);
        setStatus('anonymous');
      }),
    [],
  );

  useEffect(
    () =>
      onEndpointChange(() => {
        if (!alive.current) return;
        setUser(null);
        setIdentity(null);
        setChallenge(null);
        setStatus('anonymous');
      }),
    [],
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      const tokens: Tokens = await api.login({ email: email.trim(), password });

      if (isMfaChallenge(tokens)) {
        const next: MfaChallenge = {
          challengeToken: tokens.challengeToken,
          challengeExpiresAt: tokens.challengeExpiresAt,
          enrollmentRequired: tokens.enrollmentRequired,
        };
        setChallenge(next);
        return { kind: 'mfa', challenge: next };
      }

      if (!isSession(tokens)) {
        throw new ApiError(502, 'UPSTREAM_ERROR', 'La respuesta de acceso no es válida.');
      }

      await api.adoptSession(tokens);
      await loadProfile();
      return { kind: 'session' };
    },
    [loadProfile],
  );

  const verifyMfa = useCallback(
    async (code: string) => {
      if (!challenge) throw new ApiError(401, 'MFA_CHALLENGE_MISSING', 'El desafío venció. Inicia sesión de nuevo.');

      const tokens = await api.request<Tokens>('auth/mfa/verify', {
        method: 'POST',
        body: { challengeToken: challenge.challengeToken, code: code.trim() },
        auth: false,
      });

      if (!isSession(tokens)) throw new ApiError(502, 'UPSTREAM_ERROR', 'La verificación no devolvió una sesión válida.');

      await api.adoptSession(tokens);
      setChallenge(null);
      await loadProfile();
    },
    [challenge, loadProfile],
  );

  const requireChallenge = useCallback((): string => {
    if (!challenge) {
      throw new ApiError(401, 'MFA_CHALLENGE_MISSING', 'El desafío venció. Inicia sesión de nuevo.');
    }
    return challenge.challengeToken;
  }, [challenge]);

  const enrollMfa = useCallback(async () => {
    const challengeToken = requireChallenge();
    return api.request<MfaEnrollment>('auth/mfa/enroll', {
      method: 'POST',
      body: { challengeToken },
      auth: false,
    });
  }, [requireChallenge]);

  const confirmMfaEnrollment = useCallback(
    async (code: string) => {
      const challengeToken = requireChallenge();
      const result = await api.request<MfaConfirmation>('auth/mfa/confirm', {
        method: 'POST',
        body: { challengeToken, code: code.trim() },
        auth: false,
      });
      if (!isSession(result.session)) {
        throw new ApiError(502, 'UPSTREAM_ERROR', 'La confirmación no devolvió una sesión válida.');
      }
      await api.adoptSession(result.session);
      setChallenge(null);
      await loadProfile();
      return result.recoveryCodes;
    },
    [requireChallenge, loadProfile],
  );

  const recoverMfa = useCallback(
    async (code: string) => {
      const challengeToken = requireChallenge();
      const tokens = await api.request<Tokens>('auth/mfa/recover', {
        method: 'POST',
        body: { challengeToken, code: code.trim() },
        auth: false,
      });
      if (!isSession(tokens)) {
        throw new ApiError(502, 'UPSTREAM_ERROR', 'La recuperación no devolvió una sesión válida.');
      }
      await api.adoptSession(tokens);
      setChallenge(null);
      await loadProfile();
    },
    [requireChallenge, loadProfile],
  );

  const cancelMfa = useCallback(() => setChallenge(null), []);

  const signOut = useCallback(async () => {
    const result = await api.logout();
    if (alive.current) {
      setUser(null);
      setIdentity(null);
      setChallenge(null);
      setStatus('anonymous');
    }
    return result;
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      user,
      identity,
      challenge,
      signIn,
      verifyMfa,
      enrollMfa,
      confirmMfaEnrollment,
      recoverMfa,
      cancelMfa,
      signOut,
      restore,
    }),
    [
      status,
      user,
      identity,
      challenge,
      signIn,
      verifyMfa,
      enrollMfa,
      confirmMfaEnrollment,
      recoverMfa,
      cancelMfa,
      signOut,
      restore,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession debe usarse dentro de SessionProvider.');
  return value;
}

export const useAuthSession = useSession;
