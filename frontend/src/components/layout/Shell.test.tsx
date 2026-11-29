import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { vi } from 'vitest';
import Shell, { PageWrapper } from './Shell';
import { useAuth } from '../../contexts/AuthContext';
import type { User } from '../../types';

// ── AuthContext mock ──────────────────────────────────────────────────────────

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}));

const mockedUseAuth = vi.mocked(useAuth);

const mockUser: User = {
  id: 'steelco',
  name: 'Amithesh',
  organization: 'SteelCo Pvt Ltd',
  role: 'ORIGINATOR',
  roles: ['ORIGINATOR'],
  permissions: [
    'overview',
    'explore',
    'requests',
    'originate-invoice',
    'portfolio',
    'transactions',
    'documents',
  ],
  allowedWorkspaces: ['marketplace'],
  defaultWorkspace: 'marketplace',
};

// jsdom viewport defaults wide enough for the desktop sidebar
beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: 1280,
  });
  localStorage.clear();
});

function renderShell(initialEntry = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/dashboard" element={<div>dashboard page content</div>} />
        </Route>
        <Route path="/login" element={<div>login page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('Shell', () => {
  it('redirects to /login when no user is authenticated', () => {
    mockedUseAuth.mockReturnValue({
      user: null,
      token: null,
      login: () => {},
      loginWithCredentials: async () => {
        throw new Error('unused');
      },
      register: async () => {
        throw new Error('unused');
      },
      logout: () => {},
      on401: () => {},
    });

    renderShell();
    expect(screen.getByText('login page')).toBeInTheDocument();
    expect(screen.queryByText('dashboard page content')).not.toBeInTheDocument();
  });

  it('renders Sidebar, Header, and routed Outlet content', () => {
    mockedUseAuth.mockReturnValue({
      user: mockUser,
      token: 'tok',
      login: () => {},
      loginWithCredentials: async () => {
        throw new Error('unused');
      },
      register: async () => {
        throw new Error('unused');
      },
      logout: () => {},
      on401: () => {},
    });

    renderShell();

    // Sidebar rendered with role-appropriate nav items
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Invoice Tokenization').length).toBeGreaterThan(0);

    // Header rendered
    expect(screen.getByRole('banner')).toBeInTheDocument();

    // Routed page content rendered inside main
    expect(screen.getByText('dashboard page content')).toBeInTheDocument();
    expect(screen.getByText('dashboard page content').closest('main')).toHaveAttribute(
      'id',
      'main-content',
    );
  });

  it('renders a skip-to-content link targeting #main-content', () => {
    mockedUseAuth.mockReturnValue({
      user: mockUser,
      token: 'tok',
      login: () => {},
      loginWithCredentials: async () => {
        throw new Error('unused');
      },
      register: async () => {
        throw new Error('unused');
      },
      logout: () => {},
      on401: () => {},
    });

    renderShell();

    const skip = screen.getByRole('link', { name: /skip to main content/i });
    expect(skip).toHaveAttribute('href', '#main-content');
    expect(skip).toHaveClass('sr-only');
    // first tabbable element in the shell
    expect(document.querySelector('a')).toBe(skip);
  });

  it('filters nav items by requiredPermission against user permissions', () => {
    // ORIGINATOR without 'requests' permission should NOT see "My Invoices"
    const restrictedUser: User = {
      ...mockUser,
      permissions: mockUser.permissions.filter((p) => p !== 'requests'),
    };
    mockedUseAuth.mockReturnValue({
      user: restrictedUser,
      token: 'tok',
      login: () => {},
      loginWithCredentials: async () => {
        throw new Error('unused');
      },
      register: async () => {
        throw new Error('unused');
      },
      logout: () => {},
      on401: () => {},
    });

    renderShell();
    expect(screen.queryByText('My Invoices')).not.toBeInTheDocument();
    // items without a requiredPermission still render
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
  });
});

describe('PageWrapper', () => {
  it('wraps children in the shared page container', () => {
    const { container } = render(
      <PageWrapper>
        <div>inner</div>
      </PageWrapper>,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toHaveClass('max-w-7xl', 'mx-auto');
    expect(screen.getByText('inner')).toBeInTheDocument();
  });
});
