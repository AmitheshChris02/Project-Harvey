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

export function clearSession() {
  clearToken();
  clearStoredUser();
}
