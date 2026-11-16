import React, { createContext, useContext, useMemo, useState } from 'react';
import type { User } from '../types';
import { getToken, setToken, clearSession, getStoredUser, setStoredUser } from '../services/auth-client';
import { setTokenProvider } from '../services/api-client';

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
  const [token, setTok] = useState<string | null>(getToken());
  const [user, setUser] = useState<User | null>(getStoredUser());

  useMemo(() => { setTokenProvider(() => token); }, [token]);

  function persist(tok: string, u: User) {
    setToken(tok);
    setStoredUser(u);
    setTok(tok);
    setUser(u);
    setTokenProvider(() => tok);
  }

  async function login(email: string, password: string): Promise<User> {
    const res = await fetch(`${API}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Login failed');
    persist(data.token, data.user as User);
    return data.user as User;
  }

  async function register(form: RegisterData): Promise<User> {
    const res = await fetch(`${API}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Registration failed');
    persist(data.token, data.user as User);
    return data.user as User;
  }

  function logout() {
    clearSession();
    setTok(null);
    setUser(null);
    setTokenProvider(() => null);
  }

  const value = useMemo(() => ({ user, token, login, register, logout }), [user, token]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
