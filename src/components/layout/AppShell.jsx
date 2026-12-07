import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import ToastContainer from '../ui/ToastContainer';
import { useApp } from '../../context/AppContext';

export default function AppShell() {
  const { appearance } = useApp();
  const [collapsed, setCollapsed] = useState(appearance.sidebarDefaultCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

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
        <main
          className={`flex-1 w-full max-w-[1440px] mx-auto ${
            appearance.density === 'compact' ? 'p-4 sm:p-5' : 'p-4 sm:p-6 lg:p-8'
          }`}
        >
          <Outlet />
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
