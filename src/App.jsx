import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { destinationFor } from './lib/session';
import AppShell from './components/layout/AppShell';
import ScreenState from './components/ui/ScreenState';
import MarketingLayout from './components/marketing/MarketingLayout';
import LandingPage from './pages/marketing/LandingPage';
import { AboutPage, ContactPage, FeaturesPage, PricingPage, PrivacyPage, SolutionsPage, TermsPage } from './pages/marketing/SitePages';
import { ForgotPasswordPage, ResetPasswordPage, SignInPage, SignUpPage, VerifyEmailPage } from './pages/auth/AuthPages';
import { AccountPage, BillingPage, CheckoutPage, OnboardingPage, PlansPage, SuspendedPage } from './pages/billing/BillingPages';
import AdminPage from './pages/admin/AdminPage';
import DashboardPage from './pages/DashboardPage';
import SalesPage from './pages/SalesPage';
import { AuditPage, BranchesPage, WarehousesPage } from './pages/PlanModulesPage';
import PurchasesPage from './pages/PurchasesPage';
import InventoryPage from './pages/InventoryPage';
import CustomersPage from './pages/CustomersPage';
import CustomerDetailPage from './pages/CustomerDetailPage';
import SuppliersPage from './pages/SuppliersPage';
import SupplierDetailPage from './pages/SupplierDetailPage';
import ExpensesPage from './pages/ExpensesPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';
import PaymentsDashboardPage from './pages/PaymentsDashboardPage';
import PaymentsReceivedPage from './pages/PaymentsReceivedPage';
import PaymentsSentPage from './pages/PaymentsSentPage';
import TransactionHistoryPage from './pages/TransactionHistoryPage';

function RequireVerified({ children }) {
  const { auth } = useApp();
  if (!auth.checked) return <ScreenState title="Checking your session" />;
  if (auth.error) return <ScreenState title="API is not running" body={auth.error} />;
  if (!auth.user) return <Navigate to="/signin" replace />;
  if (!auth.user.emailVerified) return <Navigate to="/verify-email" replace />;
  return children;
}

function RequireWorkspace() {
  const { auth, workspaceReady } = useApp();
  if (!auth.checked || !workspaceReady) return <ScreenState title="Loading your workspace" />;
  if (auth.error) return <ScreenState title="API is not running" body={auth.error} />;
  if (!auth.user) return <Navigate to="/signin" replace />;
  if (!auth.user.emailVerified) return <Navigate to="/verify-email" replace />;
  if (!auth.organization?.id) return <Navigate to="/plans" replace />;
  const next = destinationFor(auth, { allowPendingDashboard: true });
  if (next && next !== '/dashboard') return <Navigate to={next} replace />;
  return <AppShell />;
}

function RequireFeature({ feature, children }) {
  const { entitlements, planFeatures, subscription, accessMode } = useApp();
  if (entitlements?.[feature]) return children;
  const included = Boolean(planFeatures?.[feature]);
  const pending = included && accessMode !== 'full' && accessMode !== 'readonly';
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-8">
      <h1 className="font-display text-2xl font-bold">
        {pending ? `${subscription?.planName || 'This plan'} is not active yet` : `Not included in ${subscription?.planName || 'this plan'}`}
      </h1>
      <p className="mt-2 max-w-lg text-sm text-slate-600">
        {pending
          ? 'The plan is saved on this workspace. Registration does not confirm payment, so this module stays locked until the server accepts payment.'
          : 'This module is turned off by the workspace plan. Upgrade from Subscription to use it. Your other records stay in place.'}
      </p>
      <a href={pending ? '/checkout' : '/billing'} className="mt-4 inline-flex text-sm font-semibold text-emerald-700">
        {pending ? 'Review payment' : 'View plans'}
      </a>
    </div>
  );
}

function RequireAdmin() {
  const { auth } = useApp();
  if (!auth.checked) return <ScreenState title="Checking access" />;
  if (!auth.user) return <Navigate to="/signin" replace />;
  if (!auth.user.emailVerified) return <Navigate to="/verify-email" replace />;
  if (!auth.user.isPlatformAdmin) {
    const next = destinationFor(auth);
    return <Navigate to={next || '/signin'} replace />;
  }
  return <AdminPage />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<MarketingLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/solutions" element={<SolutionsPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
      </Route>
      <Route path="/signin" element={<SignInPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/plans" element={<RequireVerified><PlansPage /></RequireVerified>} />
      <Route path="/onboarding" element={<RequireVerified><OnboardingPage /></RequireVerified>} />
      <Route path="/checkout" element={<RequireVerified><CheckoutPage /></RequireVerified>} />
      <Route path="/suspended" element={<RequireVerified><SuspendedPage /></RequireVerified>} />
      <Route path="/admin" element={<RequireAdmin />} />
      <Route element={<RequireWorkspace />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/sales" element={<RequireFeature feature="sales"><SalesPage /></RequireFeature>} />
        <Route path="/pos" element={<RequireFeature feature="pos"><SalesPage mode="pos" /></RequireFeature>} />
        <Route path="/warehouses" element={<RequireFeature feature="warehouses"><WarehousesPage /></RequireFeature>} />
        <Route path="/branches" element={<RequireFeature feature="multiLocation"><BranchesPage /></RequireFeature>} />
        <Route path="/audit" element={<RequireFeature feature="audit"><AuditPage /></RequireFeature>} />
        <Route path="/purchases" element={<RequireFeature feature="purchases"><PurchasesPage /></RequireFeature>} />
        <Route path="/inventory" element={<RequireFeature feature="inventory"><InventoryPage /></RequireFeature>} />
        <Route path="/customers" element={<RequireFeature feature="customers"><CustomersPage /></RequireFeature>} />
        <Route path="/customers/:id" element={<RequireFeature feature="customers"><CustomerDetailPage /></RequireFeature>} />
        <Route path="/suppliers" element={<RequireFeature feature="suppliers"><SuppliersPage /></RequireFeature>} />
        <Route path="/suppliers/:id" element={<RequireFeature feature="suppliers"><SupplierDetailPage /></RequireFeature>} />
        <Route path="/payments" element={<RequireFeature feature="payments"><PaymentsDashboardPage /></RequireFeature>} />
        <Route path="/payments/received" element={<RequireFeature feature="payments"><PaymentsReceivedPage /></RequireFeature>} />
        <Route path="/payments/sent" element={<RequireFeature feature="payments"><PaymentsSentPage /></RequireFeature>} />
        <Route path="/payments/history" element={<RequireFeature feature="payments"><TransactionHistoryPage /></RequireFeature>} />
        <Route path="/expenses" element={<RequireFeature feature="expenses"><ExpensesPage /></RequireFeature>} />
        <Route path="/reports" element={<RequireFeature feature="reports"><ReportsPage /></RequireFeature>} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  );
}
