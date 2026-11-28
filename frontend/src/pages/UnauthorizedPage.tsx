import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

/**
 * Minimal 403 view rendered by the router at `/unauthorized` and shown when
 * ProtectedRoute receives a role that is not permitted for the route.
 * Requirements: 5.3, 9.6
 */
export default function UnauthorizedPage() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 py-16 text-center">
      <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
        <ShieldAlert size={24} />
      </div>
      <h1 className="text-2xl font-bold text-slate-900">403 — Access denied</h1>
      <p className="text-sm text-slate-500 mt-2 max-w-md">
        You do not have the required role to view this page. If you believe this
        is a mistake, contact your administrator.
      </p>
      <Link
        to="/dashboard"
        className="mt-6 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
      >
        Back to dashboard
      </Link>
    </div>
  );
}
