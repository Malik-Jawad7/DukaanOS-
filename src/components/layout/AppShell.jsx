import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import ToastContainer from '../ui/ToastContainer';
import WhatsAppButton from '../marketing/WhatsAppButton';
import { useApp } from '../../context/AppContext';

export default function AppShell() {
  const { appearance, accessMode, subscription, activeBusiness } = useApp();
  const [collapsed, setCollapsed] = useState(appearance.sidebarDefaultCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const trialWarning = subscription?.status === 'trialing' && subscription.daysLeft != null && subscription.daysLeft <= 2;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar onOpenMobileNav={() => setMobileOpen(true)} />
        {activeBusiness.isDemo && (
          <p className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-950">Sample workspace. These records belong only to this demonstration account.</p>
        )}
        {accessMode === 'readonly' && (
          <p className="bg-rose-50 border-b border-rose-200 px-4 py-2 text-xs text-rose-900">
            This subscription is {subscription?.status || 'inactive'}. Records are still here. Renew from Subscription before adding sales, stock, or payments.
          </p>
        )}
        {trialWarning && accessMode === 'full' && (
          <p className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-950">
            Trial ends {subscription.trialEnd?.slice(0, 10)}. {subscription.daysLeft} day{subscription.daysLeft === 1 ? '' : 's'} left.
          </p>
        )}
        <main
          className={`flex-1 w-full max-w-[1440px] mx-auto ${
            appearance.density === 'compact' ? 'p-4 sm:p-5' : 'p-4 sm:p-6 lg:p-8'
          }`}
        >
          <Outlet />
        </main>
      </div>

      <WhatsAppButton planName={subscription?.planName || ''} />
      <ToastContainer />
    </div>
  );
}
