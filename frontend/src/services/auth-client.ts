import type { User } from '../types';

const TOKEN_KEY = 'tasr-token';
const USER_KEY  = 'tasr-user';

// localStorage can throw (private mode, blocked storage) — never let that crash the app.
const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
const remove = (k: string) => { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } };

export const getToken   = (): string | null => read(TOKEN_KEY);
export const setToken   = (t: string)       => write(TOKEN_KEY, t);
export const clearToken = ()                => remove(TOKEN_KEY);

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** True when a value has every field the shell, router and guards rely on. */
export function isValidUser(u: unknown): u is User {
  if (!u || typeof u !== 'object') return false;
  const x = u as Record<string, unknown>;
  return (
    typeof x.id === 'string' &&
    typeof x.name === 'string' &&
    typeof x.role === 'string' &&
    typeof x.defaultWorkspace === 'string' &&
    isStringArray(x.permissions) &&
    isStringArray(x.allowedWorkspaces)
  );
}

/** Stored user, or null if missing, unparsable or from an older/incompatible shape. */
export const getStoredUser = (): User | null => {
  const raw = read(USER_KEY);
  if (!raw) return null;
  try {
    const u = JSON.parse(raw);
    return isValidUser(u) ? u : null;
  } catch {
    return null;
  }
};
export const setStoredUser   = (u: User) => write(USER_KEY, JSON.stringify(u));
export const clearStoredUser = ()        => remove(USER_KEY);

export function clearSession() {
  clearToken();
  clearStoredUser();
}

/**
 * Reads the saved session as a consistent pair. If either half is missing or invalid the
 * whole session is discarded, so the app never runs with a user but no token (or vice versa).
 */
export function readSession(): { token: string | null; user: User | null } {
  const token = getToken();
  const user = getStoredUser();
  if (token && user) return { token, user };
  if (token || read(USER_KEY)) clearSession();
  return { token: null, user: null };
}
