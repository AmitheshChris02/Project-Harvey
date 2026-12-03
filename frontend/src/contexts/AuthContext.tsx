import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { User } from '../types';
import { getToken, setToken, clearSession, getStoredUser, setStoredUser, isTokenValid } from '../services/auth-client';
import { setTokenProvider, setUnauthorizedHandler } from '../services/api-client';
import { useToast } from '../components/ui';

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001';

export type RegisterData = {
  name: string;
  email: string;
  password: string;
  accountType: 'INDIVIDUAL' | 'ORGANIZATION';
  organizationName: string;
};

export type Auth = {
  user: User | null;
  token: string | null;
  /** Undefined is treated as ready for lightweight test providers. */
  isReady?: boolean;
  /** Store an already-authenticated session (token + user). */
  login: (token: string, user: User) => void;
  /** Exchange email + password for a session via the backend. */
  loginWithCredentials: (email: string, password: string) => Promise<User>;
  register: (data: RegisterData) => Promise<User>;
  logout: () => void;
  /** Hook the api client calls when any request receives a 401. */
  on401: () => void;
};

const AuthContext = createContext<Auth>({
  user: null,
  token: null,
  isReady: false,
  login: () => {},
  loginWithCredentials: async () => {
    throw new Error('not ready');
  },
  register: async () => {
    throw new Error('not ready');
  },
  logout: () => {},
  on401: () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const { show: showToast } = useToast();
  const [token, setTok] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isReady, setIsReady] = useState(false);

  // Read persisted session from localStorage on mount (tasr-token / tasr-user)
  useEffect(() => {
    try {
      const t = getToken();
      const u = getStoredUser() as User | null;
      if (t && u && isTokenValid(t)) {
        setTok(t);
        setUser(u);
        setTokenProvider(() => t);
      } else if (t || u) clearSession();
    } catch {
      // ignore storage errors (SSR / disabled storage)
    } finally {
      setIsReady(true);
    }
  }, []);

  const persist = useCallback((tok: string, u: User) => {
    setToken(tok);
    setStoredUser(u);
    setTok(tok);
    setUser(u);
    setTokenProvider(() => tok);
  }, []);

  const login = useCallback(
    (tok: string, u: User) => {
      persist(tok, u);
    },
    [persist],
  );

  const loginWithCredentials = useCallback(
    async (email: string, password: string): Promise<User> => {
      let res: Response;
      try {
        res = await fetch(`${API}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
      } catch {
        throw new Error('Cannot reach the backend. Make sure the server is running on port 3001.');
      }
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        throw new Error('The backend returned an unexpected response. Check that the server is running correctly.');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Login failed');
      persist(data.token, data.user as User);
      return data.user as User;
    },
    [persist],
  );

  const register = useCallback(
    async (form: RegisterData): Promise<User> => {
      let res: Response;
      try {
        res = await fetch(`${API}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        });
      } catch {
        throw new Error('Cannot reach the backend. Make sure the server is running on port 3001.');
      }
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        throw new Error('The backend returned an unexpected response. Check that the server is running correctly.');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Registration failed');
      persist(data.token, data.user as User);
      return data.user as User;
    },
    [persist],
  );

  const logout = useCallback(() => {
    clearSession();
    setTok(null);
    setUser(null);
    setTokenProvider(() => null);
  }, []);

  /** Called by the api client on any 401 — clears the stale session. */
  const on401 = useCallback(() => {
    if (token) {
      clearSession();
      setTok(null);
      setUser(null);
      setTokenProvider(() => null);
      showToast('Your session has expired.', { tone: 'warning' });
    }
  }, [token, showToast]);

  // Register the 401 handler with the api client
  useEffect(() => {
    setUnauthorizedHandler(on401);
    return () => setUnauthorizedHandler(null);
  }, [on401]);

  const value = useMemo(
    () => ({ user, token, isReady, login, loginWithCredentials, register, logout, on401 }),
    [user, token, isReady, login, loginWithCredentials, register, logout, on401],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
export default AuthContext;
