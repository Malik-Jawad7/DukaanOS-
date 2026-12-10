import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Receipt,
  ShoppingBag,
  Boxes,
  Users,
  Truck,
  Wallet,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  Store,
  X,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  History,
  BadgeCheck,
  Lock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true, group: 'ops' },
  { to: '/sales', label: 'Sales', icon: Receipt, group: 'ops', feature: 'sales' },
  { to: '/pos', label: 'Point of sale', icon: Receipt, group: 'ops', feature: 'pos' },
  { to: '/purchases', label: 'Purchases', icon: ShoppingBag, group: 'ops', feature: 'purchases' },
  { to: '/inventory', label: 'Inventory', icon: Boxes, group: 'ops', feature: 'inventory' },
  { to: '/warehouses', label: 'Warehouses', icon: Boxes, group: 'ops', feature: 'warehouses' },
  { to: '/payments', label: 'Payments', icon: CreditCard, end: true, group: 'payments', feature: 'payments' },
  { to: '/payments/received', label: 'Payments Received', icon: ArrowDownLeft, group: 'payments', feature: 'payments' },
  { to: '/payments/sent', label: 'Payments Sent', icon: ArrowUpRight, group: 'payments', feature: 'payments' },
  { to: '/payments/history', label: 'Transactions', icon: History, group: 'payments', feature: 'payments' },
  { to: '/customers', label: 'Customers', icon: Users, group: 'accounts', feature: 'customers' },
  { to: '/suppliers', label: 'Suppliers', icon: Truck, group: 'accounts', feature: 'suppliers' },
  { to: '/expenses', label: 'Expenses', icon: Wallet, group: 'accounts', feature: 'expenses' },
  { to: '/reports', label: 'Reports', icon: BarChart3, group: 'accounts', feature: 'reports' },
  { to: '/branches', label: 'Branches', icon: Store, group: 'accounts', feature: 'multiLocation' },
  { to: '/audit', label: 'Audit log', icon: History, group: 'accounts', feature: 'audit' },
  { to: '/billing', label: 'Subscription', icon: BadgeCheck, group: 'accounts' },
  { to: '/settings', label: 'Settings', icon: Settings, group: 'accounts' },
];

export default function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { entitlements, planFeatures, subscription, accessMode } = useApp();
  const visible = NAV_ITEMS.map((item) => {
    if (!item.feature || entitlements?.[item.feature]) return item;
    const included = Boolean(planFeatures?.[item.feature]);
    const pending = included && accessMode !== 'full' && accessMode !== 'readonly';
    return { ...item, locked: true, lockLabel: pending ? 'Payment' : 'Upgrade' };
  });
  const group = (name) => visible.filter((item) => item.group === name);
  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`print:hidden fixed lg:static inset-y-0 left-0 z-50 flex flex-col bg-[#0B1324] text-slate-300 border-r border-slate-800/80 transition-all duration-200 ease-out shrink-0 ${
          collapsed ? 'lg:w-[74px]' : 'lg:w-64'
        } w-64 ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800/80 shrink-0">
          <NavLink
            to="/dashboard"
            onClick={onCloseMobile}
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="h-9 w-9 rounded-lg bg-emerald-500 flex items-center justify-center text-slate-950 shrink-0 shadow-xs">
              <Store className="h-5 w-5 stroke-[2.2]" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-base font-bold text-white tracking-tight">
                    DukaanOS
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                    {subscription?.planName || 'Workspace'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate">Commerce Suite</p>
              </div>
            )}
          </NavLink>

          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {!collapsed && (
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Operations
            </p>
          )}
          {group('ops').map((item) => (
            <SidebarLink key={item.to} item={item} collapsed={collapsed} onClick={onCloseMobile} />
          ))}

          {group('payments').length > 0 && (
            <>
              {!collapsed ? (
                <p className="px-3 pt-4 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                  Payments & Ledger
                </p>
              ) : (
                <div className="my-3 border-t border-slate-800/80" />
              )}
              {group('payments').map((item) => (
                <SidebarLink key={item.to} item={item} collapsed={collapsed} onClick={onCloseMobile} />
              ))}
            </>
          )}

          {!collapsed ? (
            <p className="px-3 pt-4 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Accounts & Analytics
            </p>
          ) : (
            <div className="my-3 border-t border-slate-800/80" />
          )}
          {group('accounts').map((item) => (
            <SidebarLink key={item.to} item={item} collapsed={collapsed} onClick={onCloseMobile} />
          ))}
        </nav>

        {/* Collapse toggle footer */}
        <div className="p-3 border-t border-slate-800/80 hidden lg:block">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-full flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}

function SidebarLink({ item, collapsed, onClick }) {
  const Icon = item.locked ? Lock : item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onClick}
      title={collapsed ? `${item.label}${item.locked ? ` (${item.lockLabel})` : ''}` : undefined}
      className={({ isActive }) =>
        `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
          item.locked
            ? 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/40 border border-transparent'
            : isActive
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent'
        } ${collapsed ? 'justify-center px-2' : ''}`
      }
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
      {!collapsed && item.locked && <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-slate-500">{item.lockLabel}</span>}
    </NavLink>
  );
}
