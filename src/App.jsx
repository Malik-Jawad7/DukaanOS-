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

function HomeEntry() {
  const { auth } = useApp();
  if (!auth.checked) return <ScreenState title="Opening DukaanOS" />;
  const next = destinationFor(auth);
  if (auth.user && next) return <Navigate to={next} replace />;
  return <LandingPage />;
}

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
  const next = destinationFor(auth);
  if (next && next !== '/dashboard') return <Navigate to={next} replace />;
  return <AppShell />;
}

function RequireFeature({ feature, children }) {
  const { entitlements, subscription } = useApp();
  if (entitlements?.[feature]) return children;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-8">
      <h1 className="font-display text-2xl font-bold">Not included in {subscription?.planName || 'this plan'}</h1>
      <p className="mt-2 max-w-lg text-sm text-slate-600">This module is turned off by the workspace plan. Upgrade from Subscription to use it. Your other records stay in place.</p>
      <a href="/billing" className="mt-4 inline-flex text-sm font-semibold text-emerald-700">View plans</a>
    </div>
  );
}

function RequireAdmin() {
  const { auth } = useApp();
  if (!auth.checked) return <ScreenState title="Checking access" />;
  if (!auth.user) return <Navigate to="/signin" replace />;
  if (!auth.user.isPlatformAdmin) return <Navigate to="/dashboard" replace />;
  return <AdminPage />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<MarketingLayout />}>
        <Route path="/" element={<HomeEntry />} />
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
