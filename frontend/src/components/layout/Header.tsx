import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Search } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import NotificationBell from '../../features/notifications/NotificationBell';

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Derive a human-readable breadcrumb label from a URL path segment.
 * e.g. "my-portfolio" → "My Portfolio"
 */
function segmentLabel(segment: string): string {
  return segment
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Build breadcrumb items from the current pathname.
 * The first crumb is always "Home" (links to "/").
 */
function buildCrumbs(pathname: string): Array<{ label: string; href: string }> {
  const segments = pathname.split('/').filter(Boolean);
  const crumbs: Array<{ label: string; href: string }> = [
    { label: 'Home', href: '/' },
  ];
  let path = '';
  for (const seg of segments) {
    path += `/${seg}`;
    crumbs.push({ label: segmentLabel(seg), href: path });
  }
  return crumbs;
}

/** Derive up to two initials from a display name. */
function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

// ── NotificationBell (placeholder) ───────────────────────────────────────────

function HeaderNotificationBell() {
  const nav = useNavigate();
  return <NotificationBell unread={0} onClick={() => nav('/notifications')} />;
  return (
    <div className="relative">
      <button
        className="btn !p-2"
        aria-label="Notifications, 0 unread"
        type="button"
        onClick={() => nav('/notifications')}
      >
        <NotificationBell />
        {/* placeholder badge — will be replaced with live count in a future task */}
        <span
          className="absolute top-1 right-1 w-2 h-2 rounded-full bg-teal-500"
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

// ── Breadcrumb ────────────────────────────────────────────────────────────────

function Breadcrumb() {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const crumbs = buildCrumbs(pathname);

  return (
    <nav aria-label="Breadcrumb" className="hidden md:flex items-center gap-1 text-[11px] text-slate-500">
      {crumbs.map((crumb, i) => {
        const isLast = i === crumbs.length - 1;
        return (
          <React.Fragment key={crumb.href}>
            {i > 0 && (
              <span aria-hidden="true" className="text-slate-300 select-none">
                /
              </span>
            )}
            {isLast ? (
              <span className="font-semibold text-[#0F2A4A]" aria-current="page">
                {crumb.label}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => nav(crumb.href)}
                className="hover:text-[#0F2A4A] transition-colors"
              >
                {crumb.label}
              </button>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

// ── GlobalSearch ──────────────────────────────────────────────────────────────

function GlobalSearch() {
  const [query, setQuery] = useState('');
  const nav = useNavigate();

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && query.trim()) {
      nav(`/marketplace?q=${encodeURIComponent(query.trim())}`);
    }
  };

  return (
    <div className="relative hidden lg:block w-64">
      <Search
        size={14}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        type="search"
        className="input !pl-9 !py-2 !bg-slate-50"
        placeholder="Search assets, invoices…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        aria-label="Global search — press Enter to search"
      />
    </div>
  );
}

// ── UserMenu ──────────────────────────────────────────────────────────────────

function UserMenu() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleLogout = useCallback(() => {
    logout();
    nav('/login');
  }, [logout, nav]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  if (!user) return null;

  const userInitials = initials(user.name);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        className="flex items-center gap-2 pl-2 hover:opacity-80 transition-opacity"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`User menu for ${user.name}`}
      >
        {/* Avatar circle with initials */}
        <div
          className="w-8 h-8 rounded-full bg-[#e6eef7] text-[#0F2A4A] text-xs font-bold flex items-center justify-center select-none"
          aria-hidden="true"
        >
          {userInitials}
        </div>
        <div className="hidden md:block text-left">
          <div className="text-xs font-semibold text-[#0F2A4A]">{user.name}</div>
          <div className="text-[10px] text-slate-500">{user.organization}</div>
        </div>
        <ChevronDown size={13} className="text-slate-500" aria-hidden="true" />
      </button>

      {open && (
        <div
          className="absolute right-0 top-12 w-56 card p-2 z-30 shadow-lg"
          role="menu"
          aria-label="User actions"
        >
          {/* Identity summary */}
          <div className="p-2 border-b border-slate-100 mb-1">
            <div className="text-xs font-semibold text-[#0F2A4A]">{user.organization}</div>
            <div className="text-[10px] text-slate-500">
              {user.role.replaceAll('_', ' ')}
            </div>
          </div>

          {/* Logout */}
          <button
            type="button"
            role="menuitem"
            className="w-full text-left text-xs p-2 text-red-600 hover:bg-red-50 rounded flex items-center gap-2"
            onClick={handleLogout}
          >
            <LogOut size={13} aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

// ── Header ────────────────────────────────────────────────────────────────────

/**
 * Top application header.
 *
 * Renders:
 *  - Breadcrumb (derived from current route)
 *  - Global search input (Enter → /marketplace?q=...)
 *  - NotificationBell placeholder
 *  - User avatar (initials from AuthContext) + dropdown (Logout)
 */
export default function Header() {
  return (
    <header
      className="h-[68px] bg-white border-b border-slate-200 sticky top-0 z-20 px-4 md:px-7 flex items-center justify-between gap-4"
      role="banner"
    >
      {/* Left: breadcrumb + global search */}
      <div className="flex items-center gap-4 min-w-0 flex-1">
        <Breadcrumb />
        <GlobalSearch />
      </div>

      {/* Right: notifications + user menu */}
      <div className="flex items-center gap-2 shrink-0">
        <HeaderNotificationBell />
        <UserMenu />
      </div>
    </header>
  );
}
