/**
 * Role-Navigation Map
 *
 * Maps each `Role` to the nav items its Sidebar must render. Consumed by the
 * authenticated Shell/AppLayout: pick `NAV_ITEMS_BY_ROLE[user.role]`, then
 * filter by `requiredPermission` against `user.permissions`.
 *
 * `icon` is a pre-rendered Lucide React element (size 17), matching the
 * `NavItem` contract in `src/components/layout/Sidebar.tsx`.
 */

import {
  Activity,
  Archive,
  Bell,
  Building2,
  CheckSquare,
  ClipboardList,
  Globe,
  Landmark,
  LayoutDashboard,
  Receipt,
  Send,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  User,
  Wallet,
} from 'lucide-react';

import type { NavItem } from '../components/layout/Sidebar';
import type { Role } from '../types';

// ── Reusable item factories ───────────────────────────────────────────────────

const dashboard = (): NavItem => ({
  to: '/dashboard',
  label: 'Dashboard',
  icon: <LayoutDashboard size={17} />,
});

const marketplace = (): NavItem => ({
  to: '/marketplace',
  label: 'Marketplace',
  icon: <ShoppingBag size={17} />,
  requiredPermission: 'explore',
});

const portfolio = (label = 'Portfolio'): NavItem => ({
  to: '/portfolio',
  label,
  icon: <Wallet size={17} />,
  requiredPermission: 'portfolio',
});

const transactions = (): NavItem => ({
  to: '/transactions',
  label: 'Transactions',
  icon: <Activity size={17} />,
  requiredPermission: 'transactions',
});

const notifications = (): NavItem => ({
  to: '/notifications',
  label: 'Notifications',
  icon: <Bell size={17} />,
});

const profileKyc = (): NavItem => ({
  to: '/profile',
  label: 'Profile / KYC',
  icon: <User size={17} />,
});

const orgProfile = (): NavItem => ({
  to: '/org-profile',
  label: 'Org Profile',
  icon: <Building2 size={17} />,
});

const invoiceTokenization = (requiredPermission?: string): NavItem => ({
  to: '/invoices/new',
  label: 'Invoice Tokenization',
  icon: <Receipt size={17} />,
  ...(requiredPermission ? { requiredPermission } : {}),
});

const myInvoices = (): NavItem => ({
  to: '/invoices',
  label: 'My Invoices',
  icon: <ClipboardList size={17} />,
  requiredPermission: 'requests',
});

const validationTracker = (): NavItem => ({
  to: '/invoices/validation',
  label: 'Validation Tracker',
  icon: <CheckSquare size={17} />,
});

const directOffers = (requiredPermission?: string): NavItem => ({
  to: '/offers',
  label: 'Direct Offers',
  icon: <Send size={17} />,
  ...(requiredPermission ? { requiredPermission } : {}),
});

const invoicesToReview = (): NavItem => ({
  to: '/invoices/review',
  label: 'Invoices to Review',
  icon: <ClipboardList size={17} />,
});

const validationQueue = (): NavItem => ({
  to: '/operations/validation',
  label: 'Validation Queue',
  icon: <CheckSquare size={17} />,
});

const settlement = (): NavItem => ({
  to: '/operations/settlement',
  label: 'Settlement',
  icon: <Landmark size={17} />,
});

const custody = (): NavItem => ({
  to: '/operations/custody',
  label: 'Custody',
  icon: <Archive size={17} />,
});

const investments = (): NavItem => ({
  to: '/investments',
  label: 'Investments',
  icon: <TrendingUp size={17} />,
  requiredPermission: 'portfolio',
});

const governance = (): NavItem => ({
  to: '/governance',
  label: 'Governance',
  icon: <ShieldCheck size={17} />,
});

const admin = (): NavItem => ({
  to: '/admin',
  label: 'Admin',
  icon: <Globe size={17} />,
});

// ── Role-Navigation Map ───────────────────────────────────────────────────────

export const NAV_ITEMS_BY_ROLE: Record<Role, NavItem[]> = {
  PUBLIC_INVESTOR: [
    dashboard(),
    marketplace(),
    portfolio('My Portfolio'),
    transactions(),
    notifications(),
    profileKyc(),
  ],

  ORIGINATOR: [
    dashboard(),
    invoiceTokenization('originate-invoice'),
    myInvoices(),
    validationTracker(),
    directOffers(),
    marketplace(),
    portfolio(),
    transactions(),
    notifications(),
    orgProfile(),
  ],

  OBLIGOR: [
    dashboard(),
    invoicesToReview(),
    marketplace(),
    portfolio(),
    transactions(),
    notifications(),
    orgProfile(),
  ],

  CITI_OPERATIONS: [
    dashboard(),
    validationQueue(),
    directOffers(),
    marketplace(),
    portfolio('Portfolio / Holdings'),
    settlement(),
    custody(),
    transactions(),
    notifications(),
    orgProfile(),
  ],

  BANK_FINANCIER: [
    dashboard(),
    marketplace(),
    investments(),
    directOffers('make-offer'),
    portfolio(),
    transactions(),
    notifications(),
    orgProfile(),
  ],

  CITI_BUYER: [
    dashboard(),
    marketplace(),
    investments(),
    directOffers('make-offer'),
    portfolio(),
    transactions(),
    notifications(),
    orgProfile(),
  ],

  MUNICIPAL_ISSUER: [
    dashboard(),
    invoiceTokenization('originate-bond'),
    myInvoices(),
    marketplace(),
    portfolio(),
    transactions(),
    notifications(),
    orgProfile(),
  ],

  NETWORK_ADMIN: [
    // Dashboard, All sections
    dashboard(),
    invoiceTokenization('originate-invoice'),
    myInvoices(),
    validationTracker(),
    directOffers(),
    marketplace(),
    portfolio(),
    investments(),
    invoicesToReview(),
    validationQueue(),
    settlement(),
    custody(),
    transactions(),
    notifications(),
    orgProfile(),
    governance(),
    admin(),
  ],

  // Additional members of the Role union not listed in the design map.
  // Read-only oversight roles get a sensible minimal set.
  REGULATOR_OBSERVER: [
    dashboard(),
    marketplace(),
    transactions(),
    notifications(),
    governance(),
  ],

  VERIFIER: [
    dashboard(),
    validationQueue(),
    transactions(),
    notifications(),
    orgProfile(),
  ],
};
