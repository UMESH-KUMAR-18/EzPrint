import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { api, onUnauthorized } from '@/services/api';
import {
  logout,
  refreshSession,
  storeAuthTokens,
  type AuthTokens,
  type AuthUser,
} from '@/services/auth';

type AuthStatus = 'loading' | 'guest' | 'authed';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  signIn: (tokens: AuthTokens) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (user: AuthUser) => void;
  reloadUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let active = true;
    refreshSession()
      .then((tokens) => {
        if (!active) return;
        setUser(tokens?.user ?? null);
        setStatus(tokens ? 'authed' : 'guest');
      })
      .catch(async () => {
        // Offline: keep whatever profile the server gives us later; treat as guest for now.
        if (active) setStatus('guest');
      });
    return () => {
      active = false;
    };
  }, []);

  const signOut = useCallback(async () => {
    await logout();
    setUser(null);
    setStatus('guest');
  }, []);

  useEffect(() => {
    onUnauthorized(() => {
      void signOut();
    });
    return () => onUnauthorized(null);
  }, [signOut]);

  const signIn = useCallback(async (tokens: AuthTokens) => {
    await storeAuthTokens(tokens);
    setUser(tokens.user);
    setStatus('authed');
  }, []);

  const reloadUser = useCallback(async () => {
    const me = await api.me();
    setUser(me);
  }, []);

  const value = useMemo(
    () => ({ status, user, signIn, signOut, setUser, reloadUser }),
    [status, user, signIn, signOut, reloadUser]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
