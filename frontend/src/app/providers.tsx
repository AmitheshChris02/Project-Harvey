/**
 * Re-export barrel — the canonical AuthContext now lives in
 * `src/contexts/AuthContext.tsx` (spec task 3.3). This module is kept so
 * existing imports of `app/providers` continue to work.
 *
 * NOTE: `login` now takes (token, user). Use `loginWithCredentials` for the
 * email + password flow.
 */
export { AuthProvider, useAuth, default as AuthContext } from '../contexts/AuthContext';
export type { Auth, RegisterData } from '../contexts/AuthContext';
