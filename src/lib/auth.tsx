/**
 * Who is logged in. Tokens live in secure storage; the user is fetched from
 * GET /v1/me on start. Guests (`user` null) can browse; actions ask them to log in.
 */
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api, ApiError, currentSession, restoreSession, setSession } from './api';
import { useI18n } from './i18n';
import { unregisterPush } from './push';
import { readSession } from './storage';
import type { OtpRequestResponse, TokenResponse, UpdateMe, User } from './types';

type AuthState = {
  /** False until the stored session has been checked. */
  ready: boolean;
  /** Set when the stored session couldn't be checked (e.g. API unreachable). */
  bootError: string | null;
  user: User | null;
  requestCode: (phone: string) => Promise<OtpRequestResponse>;
  verifyCode: (phone: string, code: string) => Promise<TokenResponse>;
  updateMe: (changes: UpdateMe) => Promise<User>;
  /** Re-read `GET /v1/me` (roles change when staff approve or revoke something). */
  refreshUser: () => Promise<void>;
  logOut: () => Promise<void>;
  retryBoot: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLocale } = useI18n();
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);
  const [user, setUserState] = useState<User | null>(null);

  const expired = useCallback(() => setUserState(null), []);

  const setUser = useCallback(
    (next: User) => {
      setUserState(next);
      setLocale(next.locale);
    },
    [setLocale]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await readSession();
        if (stored) {
          restoreSession(stored, expired);
          const me = await api.get<User>('/v1/me');
          if (!cancelled) setUser(me);
        }
        if (!cancelled) setBootError(null);
      } catch (error) {
        // 401s are handled by the client (session cleared). Anything else —
        // usually the API being unreachable — keeps the session for a retry.
        if (!cancelled && !(error instanceof ApiError && error.status === 401)) {
          setBootError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bootAttempt, expired, setUser]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      bootError,
      user,
      requestCode: (phone) =>
        api.post<OtpRequestResponse>('/v1/auth/otp/request', { phone }, { auth: false }),
      verifyCode: async (phone, code) => {
        const tokens = await api.post<TokenResponse>(
          '/v1/auth/otp/verify',
          { phone, code },
          { auth: false }
        );
        await setSession(
          { accessToken: tokens.access_token, refreshToken: tokens.refresh_token },
          expired
        );
        setUser(tokens.user);
        return tokens;
      },
      updateMe: async (changes) => {
        const me = await api.patch<User>('/v1/me', changes);
        setUser(me);
        return me;
      },
      refreshUser: async () => {
        if (!currentSession()) return;
        setUser(await api.get<User>('/v1/me'));
      },
      logOut: async () => {
        const session = currentSession();
        if (session) {
          // While the session is still valid: stop pushes to this device.
          await unregisterPush();
          // Best effort: the local session is cleared even if this fails.
          await api
            .post('/v1/auth/logout', { refresh_token: session.refreshToken }, { auth: false })
            .catch(() => undefined);
        }
        await setSession(null);
        setUserState(null);
      },
      retryBoot: () => {
        setReady(false);
        setBootAttempt((n) => n + 1);
      },
    }),
    [ready, bootError, user, expired, setUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** The logged-in user; only use in screens that are protected (signed-in only). */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error('No user');
  return user;
}
