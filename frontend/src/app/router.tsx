import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LandingPage } from '../components/landing/LandingPage';
import Shell from '../components/layout/Shell';
import ProtectedRoute from '../components/routing/ProtectedRoute';
import { Skeleton } from '../components/ui';
import FeaturePage from '../pages/FeaturePage';
import UnauthorizedPage from '../pages/UnauthorizedPage';
import InvoiceWizard from '../features/invoice/wizard/InvoiceWizard';
import MyInvoicesPage from '../features/invoice/MyInvoicesPage';
import IncomingOffers from '../features/offers/IncomingOffers';
import OfferDetail from '../features/offers/OfferDetail';
import MarketplacePage from '../features/marketplace/MarketplacePage';
import InvoiceTokenDetail from '../features/marketplace/InvoiceTokenDetail';
import PortfolioPage from '../features/portfolio/PortfolioPage';
import TransactionsPage from '../features/transactions/TransactionsPage';
import NotificationPanel from '../features/notifications/NotificationPanel';
import ProfilePage from '../features/profile/ProfilePage';
import InvoicesToReview from '../features/validation/payer/InvoicesToReview';
import InvoiceReviewDetail from '../features/validation/payer/InvoiceReviewDetail';
import ValidationQueue from '../features/validation/custodian/ValidationQueue';

const LoginPage = lazy(() => import('../pages/LoginPage'));
const SignupPage = lazy(() => import('../pages/SignupPage'));
const DashboardPage = lazy(() => import('../pages/DashboardPage'));
const fallback = <div className="p-8"><Skeleton lines={5} /></div>;
const originatorRoles = ['ORIGINATOR', 'MUNICIPAL_ISSUER', 'NETWORK_ADMIN'] as const;

export default function AppRouter() {
  return <BrowserRouter><Suspense fallback={fallback}><Routes>
    <Route path="/" element={<LandingPage />} />
    <Route path="/login" element={<LoginPage />} /><Route path="/signup" element={<SignupPage />} />
    <Route path="/forgot-password" element={<FeaturePage title="Reset password" publicPage />} />
    <Route element={<ProtectedRoute />}><Route element={<Shell />}>
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/marketplace" element={<div className="max-w-7xl mx-auto p-6"><h1 className="page-title mb-6">Marketplace</h1><MarketplacePage /></div>} />
      <Route path="/marketplace/:id" element={<div className="max-w-5xl mx-auto p-6"><InvoiceTokenDetail /></div>} />
      <Route path="/portfolio" element={<div className="max-w-7xl mx-auto p-6"><h1 className="page-title mb-6">Portfolio</h1><PortfolioPage /></div>} /><Route path="/investments" element={<div className="max-w-7xl mx-auto p-6"><h1 className="page-title mb-6">Investments</h1><PortfolioPage /></div>} />
      <Route path="/transactions" element={<div className="max-w-7xl mx-auto p-6"><h1 className="page-title mb-6">Transactions</h1><TransactionsPage /></div>} /><Route path="/notifications" element={<div className="max-w-3xl mx-auto p-6"><h1 className="page-title mb-6">Notifications</h1><NotificationPanel /></div>} />
      <Route path="/profile" element={<div className="max-w-5xl mx-auto p-6"><h1 className="page-title mb-6">Profile &amp; KYC</h1><ProfilePage /></div>} /><Route path="/org-profile" element={<div className="max-w-5xl mx-auto p-6"><h1 className="page-title mb-6">Organization profile</h1><ProfilePage /></div>} />
      <Route path="/offers" element={<div className="max-w-5xl mx-auto p-6"><h1 className="page-title mb-6">Direct offers</h1><IncomingOffers /></div>} /><Route path="/offers/:id" element={<div className="max-w-5xl mx-auto p-6"><h1 className="page-title mb-6">Offer details</h1><OfferDetail /></div>} />
      <Route element={<ProtectedRoute roles={[...originatorRoles]} />}>
        <Route path="/invoices" element={<div className="max-w-6xl mx-auto p-6"><h1 className="page-title mb-6">My invoices</h1><MyInvoicesPage /></div>} />
        <Route path="/invoices/new" element={<div className="max-w-5xl mx-auto p-6"><h1 className="page-title mb-6">Invoice tokenization</h1><InvoiceWizard /></div>} />
        <Route path="/invoices/validation" element={<div className="max-w-6xl mx-auto p-6"><h1 className="page-title mb-6">Validation tracker</h1><MyInvoicesPage /></div>} />
      </Route>
      <Route path="/invoices/review" element={<div className="max-w-6xl mx-auto p-6"><h1 className="page-title mb-6">Invoices to review</h1><InvoicesToReview /></div>} /><Route path="/invoices/review/:id" element={<div className="max-w-5xl mx-auto p-6"><InvoiceReviewDetail /></div>} /><Route path="/operations/validation" element={<div className="max-w-6xl mx-auto p-6"><h1 className="page-title mb-6">Validation queue</h1><ValidationQueue /></div>} /><Route path="/operations/:section" element={<FeaturePage title="Operations" kind="transactions" />} /><Route path="/governance" element={<FeaturePage title="Governance" kind="transactions" />} /><Route path="/admin" element={<FeaturePage title="Administration" kind="profile" />} />
    </Route></Route>
    <Route path="/unauthorized" element={<UnauthorizedPage />} /><Route path="*" element={<Navigate to="/" replace />} />
  </Routes></Suspense></BrowserRouter>;
}
