import React from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import Sidebar from './Sidebar';
import Header from './Header';
import { NAV_ITEMS_BY_ROLE } from '../../config/nav';
import { useAuth } from '../../contexts/AuthContext';
import type { NavItem } from './Sidebar';

// ── PageWrapper ───────────────────────────────────────────────────────────────

/**
 * Standard content wrapper for routed pages: centered max-width container
 * with consistent padding. Pages render inside `<Shell>`, so they use this
 * to opt into the shared page gutters.
 */
export function PageWrapper({ children }: { children: React.ReactNode }) {
  return <div className="max-w-7xl mx-auto px-4 md:px-7 py-6">{children}</div>;
}

// ── Shell ─────────────────────────────────────────────────────────────────────

/**
 * Authenticated application shell.
 *
 * Composes the role-driven `Sidebar`, the top `Header`, and the routed page
 * content (`<Outlet />`). Redirects to `/login` when no user is present in
 * `AuthContext`. Includes a skip-to-content link for keyboard users.
 */
export default function Shell() {
  const { user } = useAuth();
  const { pathname } = useLocation();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Role-based nav items, further filtered by the user's permissions when an
  // item declares `requiredPermission` (see `src/config/nav.tsx`).
  const navItems: NavItem[] = (
    NAV_ITEMS_BY_ROLE[user.role] ?? []
  ).filter(
    (item) =>
      !item.requiredPermission || user.permissions.includes(item.requiredPermission),
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell flex min-h-screen">
        {/* Skip-to-content link — visually hidden until focused (a11y) */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-[2px] focus:bg-passbook focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
        >
          Skip to main content
        </a>

        <Sidebar navItems={navItems} />

        {/* Right column: sticky header + scrollable page content */}
        <div className="flex-1 flex flex-col min-w-0">
          <Header />
          <main id="main-content" className="app-main flex-1" tabIndex={-1}>
            <div className="app-glow" aria-hidden="true" />
            {/* Keyed on the path so each page eases in on navigation. */}
            <motion.div
              key={pathname}
              className="relative"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <Outlet />
            </motion.div>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}
