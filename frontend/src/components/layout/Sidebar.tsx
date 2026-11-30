import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Menu, X } from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  requiredPermission?: string;
  /**
   * Whether this link should also stay highlighted on a sub-route (e.g. `/marketplace/:id`
   * staying on the "Marketplace" tab). Defaults to true (exact match only) — set it to
   * false only when a deeper, unlisted sub-route genuinely belongs to this tab. Getting
   * this wrong is what previously made two sidebar items (e.g. "My Invoices" and "Invoice
   * Tokenization", both under `/invoices/...`) light up at once.
   */
  end?: boolean;
}

interface SidebarProps {
  navItems: NavItem[];
}

// ── Constants ─────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'tasr-sidebar-collapsed';
const DESKTOP_BREAKPOINT = 1024;

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeCollapsed(value: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // ignore storage errors
  }
}

// ── Sidebar ───────────────────────────────────────────────────────────────────

export default function Sidebar({ navItems }: SidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [isDesktop, setIsDesktop] = useState<boolean>(
    () => window.innerWidth >= DESKTOP_BREAKPOINT,
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);

  // Track viewport width to switch between desktop and mobile modes
  useEffect(() => {
    function handleResize() {
      const desktop = window.innerWidth >= DESKTOP_BREAKPOINT;
      setIsDesktop(desktop);
      if (desktop) {
        setMobileOpen(false);
      }
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Persist collapsed state to localStorage (desktop only)
  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      writeCollapsed(next);
      return next;
    });
  }, []);

  // Trap focus inside drawer and close on ESC (mobile)
  useEffect(() => {
    if (!mobileOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  // ── Desktop Sidebar ────────────────────────────────────────────────────────

  if (isDesktop) {
    return (
      <aside
        className={[
          'sidebar flex flex-col bg-paper border-r border-rule h-screen sticky top-0 overflow-y-auto no-scrollbar transition-all duration-200',
          collapsed ? 'sidebar--collapsed' : 'sidebar--expanded',
          'shrink-0',
        ].join(' ')}
        aria-label="Main navigation"
      >
        {/* Logo / wordmark area */}
        <div
          className={[
            'flex items-center border-b border-rule shrink-0',
            collapsed ? 'h-16 justify-center px-0' : 'h-16 px-5 gap-3',
          ].join(' ')}
        >
          <div className="w-8 h-8 rounded-[2px] bg-passbook flex items-center justify-center shrink-0">
            <span className="text-white text-[13px] font-semibold tracking-tight">H</span>
          </div>
          {!collapsed && (
            <span className="text-ink font-semibold text-[15px] leading-tight tracking-tight">
              Harvey
            </span>
          )}
        </div>

        {/* Nav items */}
        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Sidebar navigation">
          {navItems.map((item) => (
            <DesktopNavLink key={item.to} item={item} collapsed={collapsed} />
          ))}
        </nav>

        {/* Collapse toggle */}
        <div className="shrink-0 border-t border-rule p-3">
          <button
            onClick={toggleCollapsed}
            className={[
              'nav-link w-full text-slate-500 hover:text-ink',
              collapsed ? 'justify-center' : '',
            ].join(' ')}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight size={16} aria-hidden="true" />
            ) : (
              <>
                <ChevronLeft size={16} aria-hidden="true" />
                <span className="text-xs font-medium">Collapse sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>
    );
  }

  // ── Mobile: Menu button + Drawer overlay ──────────────────────────────────

  return (
    <>
      {/* Menu toggle button — rendered inline; parent (Header/Shell) can position it */}
      <button
        onClick={() => setMobileOpen(true)}
        className="fixed top-4 left-4 z-40 p-2 rounded-[2px] bg-paper border border-rule text-ink hover:bg-slate-100"
        aria-label="Open navigation menu"
        aria-expanded={mobileOpen}
        aria-controls="mobile-sidebar"
      >
        <Menu size={20} aria-hidden="true" />
      </button>

      {/* Overlay backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Drawer */}
      <aside
        ref={drawerRef}
        id="mobile-sidebar"
        className={[
          'fixed top-0 left-0 z-50 h-full w-72 bg-paper border-r border-rule flex flex-col',
          'transform transition-transform duration-300 ease-in-out',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
        aria-label="Mobile navigation"
        aria-hidden={!mobileOpen}
      >
        {/* Drawer header */}
        <div className="flex items-center justify-between h-16 px-5 border-b border-rule shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-[2px] bg-passbook flex items-center justify-center shrink-0">
              <span className="text-white text-[13px] font-semibold tracking-tight">H</span>
            </div>
            <span className="text-ink font-semibold text-[15px] tracking-tight">Harvey</span>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-[2px] text-slate-500 hover:bg-slate-100 hover:text-ink"
            aria-label="Close navigation menu"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Nav items */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Mobile navigation links">
          {navItems.map((item) => (
            <MobileNavLink
              key={item.to}
              item={item}
              onNavigate={() => setMobileOpen(false)}
            />
          ))}
        </nav>
      </aside>
    </>
  );
}

// ── Desktop nav link ──────────────────────────────────────────────────────────

function DesktopNavLink({
  item,
  collapsed,
}: {
  item: NavItem;
  collapsed: boolean;
}) {
  return (
    <NavLink
      to={item.to}
      end={item.end ?? true}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        [
          'nav-link',
          collapsed ? 'justify-center px-0 py-3' : '',
          isActive ? 'active' : '',
        ]
          .filter(Boolean)
          .join(' ')
      }
    >
      {({ isActive }) => (
        <>
          {/* Icon — always visible */}
          <span
            className={[
              'shrink-0 flex items-center justify-center',
              isActive ? 'text-ink' : 'text-slate-500',
            ].join(' ')}
            aria-hidden="true"
          >
            {item.icon}
          </span>
          {/* Label — hidden when collapsed */}
          {!collapsed && (
            <span
              className={[
                'truncate text-[13px]',
                isActive ? 'font-bold text-ink' : 'font-medium text-slate-600',
              ].join(' ')}
            >
              {item.label}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

// ── Mobile nav link ───────────────────────────────────────────────────────────

function MobileNavLink({
  item,
  onNavigate,
}: {
  item: NavItem;
  onNavigate: () => void;
}) {
  return (
    <NavLink
      to={item.to}
      end={item.end ?? true}
      onClick={onNavigate}
      className={({ isActive }) =>
        ['nav-link', isActive ? 'active' : ''].filter(Boolean).join(' ')
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={[
              'shrink-0 flex items-center justify-center',
              isActive ? 'text-ink' : 'text-slate-500',
            ].join(' ')}
            aria-hidden="true"
          >
            {item.icon}
          </span>
          <span
            className={[
              'truncate text-[13px]',
              isActive ? 'font-bold text-ink' : 'font-medium text-slate-600',
            ].join(' ')}
          >
            {item.label}
          </span>
        </>
      )}
    </NavLink>
  );
}
