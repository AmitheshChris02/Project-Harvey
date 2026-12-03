const TOKEN_KEY = 'tasr-token';
const USER_KEY  = 'tasr-user';

export const getToken  = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setToken  = (t: string)       => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = ()               => localStorage.removeItem(TOKEN_KEY);

export const getStoredUser = (): any | null => {
  const raw = localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
};
export const setStoredUser  = (u: any) => localStorage.setItem(USER_KEY, JSON.stringify(u));
export const clearStoredUser = ()      => localStorage.removeItem(USER_KEY);

const JWT_SHAPE = /^[\w-]+\.[\w-]+\.[\w-]+$/;

/** Returns whether a stored token is a parseable, non-expired JWT. */
export function isTokenValid(token: string | null | undefined): boolean {
  if (!token || !JWT_SHAPE.test(token)) return false;
  try {
    const payloadB64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(atob(payloadB64).split('').map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
    const payload = JSON.parse(json) as { exp?: unknown };
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp) && payload.exp >= Date.now() / 1000;
  } catch {
    return false;
  }
}

export function clearSession() {
  clearToken();
  clearStoredUser();
}
