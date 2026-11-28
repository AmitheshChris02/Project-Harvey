import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { LayoutDashboard } from 'lucide-react';
import Sidebar, { NavItem } from './Sidebar';

const navItems: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={17} /> },
  { to: '/marketplace', label: 'Marketplace', icon: <LayoutDashboard size={17} />, requiredPermission: 'explore' },
];

function renderSidebar(initialEntry = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Sidebar navItems={navItems} />
      <Routes>
        <Route path="/dashboard" element={<div>dashboard page</div>} />
        <Route path="/marketplace" element={<div>marketplace page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width,
  });
  window.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
  localStorage.clear();
  setViewport(1280); // desktop by default
});

describe('Sidebar (desktop)', () => {
  it('renders all nav item labels when expanded', () => {
    renderSidebar();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Marketplace')).toBeInTheDocument();
  });

  it('applies active state to the current route nav item', () => {
    renderSidebar('/marketplace');
    const active = screen.getByText('Marketplace').closest('a');
    expect(active).toHaveClass('active');
    // label is bold on the active link
    expect(screen.getByText('Marketplace')).toHaveClass('font-bold');
    // non-active link is not bold
    expect(screen.getByText('Dashboard')).not.toHaveClass('font-bold');
  });

  it('toggles collapse, persists to localStorage, and hides labels', async () => {
    const user = userEvent.setup();
    renderSidebar();

    const collapseBtn = screen.getByLabelText('Collapse sidebar');
    await user.click(collapseBtn);

    expect(localStorage.getItem('tasr-sidebar-collapsed')).toBe('true');
    expect(screen.getByLabelText('Expand sidebar')).toBeInTheDocument();
    // labels hidden, icons still visible
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
    expect(document.querySelectorAll('nav a svg').length).toBeGreaterThan(0);
  });

  it('reads collapsed state from localStorage on mount', () => {
    localStorage.setItem('tasr-sidebar-collapsed', 'true');
    renderSidebar();
    expect(screen.getByLabelText('Expand sidebar')).toBeInTheDocument();
    expect(screen.queryByText('Marketplace')).not.toBeInTheDocument();
  });
});

describe('Sidebar (mobile)', () => {
  it('renders a Menu button and drawer below 1024px, opens on click', async () => {
    const user = userEvent.setup();
    setViewport(800);
    renderSidebar();

    const menuBtn = screen.getByLabelText('Open navigation menu');
    await user.click(menuBtn);

    const drawer = document.getElementById('mobile-sidebar');
    expect(drawer).toBeInTheDocument();
    expect(drawer).toHaveClass('translate-x-0');
    // expanded labels visible in the drawer
    expect(within(drawer as HTMLElement).getByText('Dashboard')).toBeInTheDocument();

    // clicking a nav link closes the drawer
    await user.click(within(drawer as HTMLElement).getByText('Marketplace'));
    expect(drawer).toHaveClass('-translate-x-full');
  });
});
