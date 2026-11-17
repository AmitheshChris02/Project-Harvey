import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { User } from '../types';
import { setToken, clearSession, setStoredUser, readSession, isValidUser } from '../services/auth-client';
import { setTokenProvider, setUnauthorizedHandler } from '../services/api-client';
import { useQueryClient } from '@tanstack/react-query';

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001';

type Auth = {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<User>;
  register: (data: RegisterData) => Promise<User>;
  logout: () => void;
};

export type RegisterData = {
  name: string;
  email: string;
  password: string;
  role: string;
  organizationName: string;
};

const AuthContext = createContext<Auth>({
  user: null, token: null,
  login: async () => { throw new Error('not ready'); },
  register: async () => { throw new Error('not ready'); },
  logout: () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  // Read once: a corrupted or half-saved session is discarded instead of crashing the app.
  const [initial] = useState(readSession);
  const [token, setTok] = useState<string | null>(initial.token);
  const [user, setUser] = useState<User | null>(initial.user);

  const queryClient = useQueryClient();

  useMemo(() => { setTokenProvider(() => token); }, [token]);

  // Expired/invalid token → sign out; Shell then redirects to /login.
  useEffect(() => { setUnauthorizedHandler(() => logout()); }, []);

  function persist(tok: string, u: User) {
    // The shell, router and guards depend on these fields — refuse a malformed login response.
    if (!tok || !isValidUser(u)) throw new Error('Unexpected response from the login service. Please try again.');
    // Drop anything cached for a previous account before switching user.
    queryClient.clear();
    setToken(tok);
    setStoredUser(u);
    setTok(tok);
    setUser(u);
    setTokenProvider(() => tok);
  }

  /**
   * POSTs to an auth endpoint and returns the parsed body. Handles the cases a plain `res.json()`
   * gets wrong: server unreachable, and non-JSON bodies (e.g. an HTML 502 page from a proxy).
   */
  async function authRequest(path: string, body: unknown, failure: string): Promise<{ token?: string; user?: unknown }> {
    let res: Response;
    try {
      res = await fetch(`${API}/api${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('Cannot reach the server. Check that the backend is running and try again.');
    }
    const text = await res.text();
    let data: { token?: string; user?: unknown; error?: unknown } | null = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) {
      const msg = data && typeof data.error === 'string' ? data.error : `${failure} (server responded ${res.status}).`;
      throw new Error(msg);
    }
    if (!data) throw new Error(`${failure}: the server sent an unexpected response.`);
    return data;
  }

  async function login(email: string, password: string): Promise<User> {
    const data = await authRequest('/auth/login', { email, password }, 'Login failed');
    persist(data.token as string, data.user as User);
    return data.user as User;
  }

  async function register(form: RegisterData): Promise<User> {
    const data = await authRequest('/auth/register', form, 'Registration failed');
    persist(data.token as string, data.user as User);
    return data.user as User;
  }

  function logout() {
    clearSession();
    setTok(null);
    setUser(null);
    setTokenProvider(() => null);
    queryClient.clear();
  }

  const value = useMemo(() => ({ user, token, login, register, logout }), [user, token]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
