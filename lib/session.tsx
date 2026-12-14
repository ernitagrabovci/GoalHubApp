import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import * as auth from '@/lib/api/auth';
import { ApiError } from '@/lib/api/errors';
import { toSessionUser } from '@/lib/api/mappers';
import { clearToken, getToken, setToken } from '@/lib/api/token-store';
import type { ApiClub, ApiUser, SessionResponse } from '@/lib/api/types';
import type { SubscriptionSnapshot } from '@/lib/subscription-access';

export type Role = 'administrator' | 'trainer' | 'player' | 'parent' | 'financier';

export type SessionUser = {
  id: number;
  role: Role;
  name: string;
  initials: string;
  email: string;
  club: string;
  subtitle: string;
  color: string;
  language?: 'sq' | 'en';
};

export const ROLE_ORDER: Role[] = ['administrator', 'trainer', 'player', 'parent', 'financier'];

export const ROLE_LABELS: Record<Role, string> = {
  administrator: 'admin',
  trainer: 'trainer',
  player: 'player',
  parent: 'parent',
  financier: 'finance',
};

/** `loading` until the stored token has been checked on launch. */
export type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

type UpdateProfileInput = {
  name: string;
  email: string;
  password?: string;
  language?: 'sq' | 'en';
};

type SessionValue = {
  user: SessionUser | null;
  /** The raw club record — name and status the paywall gate reads. */
  club: ApiClub | null;
  /** The server's paywall verdict for this user's club. */
  subscriptionActive: boolean | null;
  /** The club has recurring billing, so renewals are automatic. */
  hasSubscription: boolean | null;
  token: string | null;
  status: SessionStatus;
  /** Store a session returned by login or by the 2FA challenge. */
  completeSignIn: (result: SessionResponse) => Promise<void>;
  /** Re-read the user + club from the API (e.g. after a payment). */
  refresh: () => Promise<SubscriptionSnapshot | null>;
  signOut: () => void;
  updateProfile: (input: UpdateProfileInput) => Promise<void>;
  changePassword: (currentPassword: string, password: string) => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [club, setClub] = useState<ApiClub | null>(null);
  const [subscriptionActive, setSubscriptionActive] = useState<boolean | null>(null);
  const [hasSubscription, setHasSubscription] = useState<boolean | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [status, setStatus] = useState<SessionStatus>('loading');

  // Restore a stored token on launch. A 401 means the token is dead, so drop
  // it; a network failure keeps it so the next launch can retry.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const stored = await getToken();
      if (!stored) {
        if (!cancelled) setStatus('signedOut');
        return;
      }

      try {
        const {
          user: apiUser,
          club: apiClub,
          subscription_active,
          has_subscription,
        } = await auth.me(stored);
        if (cancelled) return;
        setTokenState(stored);
        setClub(apiClub);
        setSubscriptionActive(subscription_active ?? apiClub?.subscription_active ?? null);
        setHasSubscription(has_subscription ?? null);
        setUser(toSessionUser(apiUser, apiClub));
        setStatus('signedIn');
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          await clearToken();
        }
        setStatus('signedOut');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const completeSignIn = useCallback(async (result: SessionResponse) => {
    await setToken(result.token);
    setTokenState(result.token);
    setClub(result.club);
    setSubscriptionActive(result.subscription_active ?? result.club?.subscription_active ?? null);
    setHasSubscription(result.has_subscription ?? null);
    setUser(toSessionUser(result.user, result.club));
    setStatus('signedIn');
  }, []);

  const refresh = useCallback(async (): Promise<SubscriptionSnapshot | null> => {
    if (!token) return null;
    const {
      user: apiUser,
      club: apiClub,
      subscription_active,
      has_subscription,
    } = await auth.me(token);
    const verdict = subscription_active ?? apiClub?.subscription_active ?? null;
    setClub(apiClub);
    setSubscriptionActive(verdict);
    setHasSubscription(has_subscription ?? null);
    setUser(toSessionUser(apiUser, apiClub));
    return { subscription_active: verdict, has_subscription, club: apiClub };
  }, [token]);

  const signOut = useCallback(() => {
    const current = token;
    setUser(null);
    setClub(null);
    setSubscriptionActive(null);
    setHasSubscription(null);
    setTokenState(null);
    setStatus('signedOut');
    clearToken().catch(() => {});
    if (current) auth.logout(current).catch(() => {});
  }, [token]);

  const updateProfile = useCallback(
    async ({ name, email, password, language }: UpdateProfileInput) => {
      if (!token || !user) throw new ApiError('You are not signed in.', 401);

      const nextName = name.trim();
      const nextEmail = email.trim();
      const emailChanged = nextEmail !== '' && nextEmail !== user.email;

      if (emailChanged && !password) {
        throw new ApiError('Enter your password to change your email.', 422);
      }

      let apiUser: ApiUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: null,
      };

      if (nextName && (nextName !== user.name || language !== undefined)) {
        apiUser = (await auth.updateProfile(token, nextName, language)).user;
      }
      if (emailChanged) {
        apiUser = (await auth.updateEmail(token, nextEmail, password as string)).user;
      }

      setUser(toSessionUser(apiUser, club));
    },
    [token, user, club]
  );

  const changePassword = useCallback(
    async (currentPassword: string, password: string) => {
      if (!token) throw new ApiError('You are not signed in.', 401);
      await auth.changePassword(token, currentPassword, password);
    },
    [token]
  );

  const value = useMemo<SessionValue>(
    () => ({
      user,
      club,
      subscriptionActive,
      hasSubscription,
      token,
      status,
      completeSignIn,
      refresh,
      signOut,
      updateProfile,
      changePassword,
    }),
    [
      user,
      club,
      subscriptionActive,
      hasSubscription,
      token,
      status,
      completeSignIn,
      refresh,
      signOut,
      updateProfile,
      changePassword,
    ]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within a SessionProvider');
  return ctx;
}
