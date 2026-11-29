import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { Role } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { isTokenValid } from '../../services/auth-client';

/**
 * Session-token validation (design.md — Session Token Validation).
 *
 * Three checks, in order:
 *   1. Absent                                  → invalid
 *   2. Not a three-part dot-separated JWT shape → invalid
 *   3. Decoded `exp` (seconds) < Date.now()/1000 → invalid (expired)
 *
 * A malformed base64 payload or an unparseable/missing `exp` claim is also
 * treated as invalid — the token cannot be trusted.
 * Requirements: 5.2, 5.7
 */
export type ProtectedRouteProps = {
  /** When provided, the signed-in user's role must be one of these. */
  roles?: Role[];
};

/**
 * Route guard for every authenticated route (design.md — single guard
 * component; requirements 5.1–5.7, 9.6).
 *
 * - No valid token in AuthContext / localStorage → `<Navigate to="/login" replace />`
 *   (carries `state.from` so LoginForm can send the user back).
 * - Valid token but role not in `roles` → `<Navigate to="/unauthorized" replace />`
 * - Otherwise renders `<Outlet />`.
 *
 * No redirect loop: the login route itself is public and never rendered inside
 * a ProtectedRoute, so redirecting to `/login` from here terminates.
 */
export default function ProtectedRoute({ roles }: ProtectedRouteProps) {
  const { token, user, isReady, logout } = useAuth();
  const location = useLocation();

  if (isReady === false) return null;

  if (!isTokenValid(token) || !user) {
    if (token || user) logout();
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <Outlet />;
}
