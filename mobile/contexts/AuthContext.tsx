import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { apiFetch, setUnauthorizedHandler } from '../lib/api';
import type { AuthUser } from '../lib/auth-storage';
import { clearAuth, getStoredToken, getStoredUser, setAuth as persistAuth } from '../lib/auth-storage';

type AuthState = {
  token: string | null;
  user: AuthUser | null;
  isLoaded: boolean;
};

type AuthContextValue = AuthState & {
  setAuth: (token: string, user: AuthUser) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ token: null, user: null, isLoaded: false });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [token, user] = await Promise.all([getStoredToken(), getStoredUser()]);
      if (cancelled) return;
      if (!token || !user) {
        setState({ token: null, user: null, isLoaded: true });
        return;
      }
      // Silently renew the 30-day mobile token (recently-expired ones still refresh).
      try {
        const res = await apiFetch('auth/mobile-refresh', { method: 'POST', token });
        if (res.ok) {
          const data = (await res.json()) as { token: string; user: AuthUser };
          await persistAuth(data.token, data.user);
          if (!cancelled) setState({ token: data.token, user: data.user, isLoaded: true });
          return;
        }
        if (res.status === 401) {
          await clearAuth();
          if (!cancelled) setState({ token: null, user: null, isLoaded: true });
          return;
        }
      } catch {
        // Network/server hiccup — keep the stored session and carry on.
      }
      if (!cancelled) setState({ token, user, isLoaded: true });
    })();
    return () => { cancelled = true; };
  }, []);

  const setAuth = useCallback(async (token: string, user: AuthUser) => {
    await persistAuth(token, user);
    setState({ token, user, isLoaded: true });
  }, []);

  const signOut = useCallback(async () => {
    await clearAuth();
    setState({ token: null, user: null, isLoaded: true });
  }, []);

  useEffect(() => {
    let lastAlertAt = 0;
    setUnauthorizedHandler(() => {
      void signOut();
      const now = Date.now();
      if (now - lastAlertAt > 10_000) {
        lastAlertAt = now;
        Alert.alert('Session expired', 'Please sign in again.');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  return (
    <AuthContext.Provider value={{ ...state, setAuth, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
