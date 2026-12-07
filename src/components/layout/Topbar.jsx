import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  Check,
  ChevronDown,
  Menu,
  Search,
  Settings,
  User,
  LogOut,
  Boxes,
  Users,
  Receipt,
  Truck,
  CreditCard,
} from 'lucide-react';
import { useApp, calcSaleTotals } from '../../context/AppContext';

export default function Topbar({ onOpenMobileNav }) {
  const navigate = useNavigate();
  const {
    businesses,
    activeBusiness,
    setActiveBusinessId,
    notifications,
    markAllNotificationsRead,
    userProfile,
    products,
    customers,
    suppliers,
    sales,
    payments,
    formatMoney,
    pushToast,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [bizOpen, setBizOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef(null);
  const bizRef = useRef(null);
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchFocused(false);
      if (bizRef.current && !bizRef.current.contains(e.target)) setBizOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const matchedProducts = products
      .filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
      .slice(0, 3)
      .map((p) => ({
        id: p.id,
        type: 'Product',
        title: p.name,
        meta: `${p.sku} · Stock: ${p.stock}`,
        icon: Boxes,
        route: '/inventory',
      }));

    const matchedCustomers = customers
      .filter((c) => c.name.toLowerCase().includes(q) || c.city.toLowerCase().includes(q))
      .slice(0, 3)
      .map((c) => ({
        id: c.id,
        type: 'Customer',
        title: c.name,
        meta: `${c.city} · Balance: ${formatMoney(c.outstandingBalance)}`,
        icon: Users,
        route: `/customers/${c.id}`,
      }));

    const matchedSuppliers = suppliers
      .filter((s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))
      .slice(0, 2)
      .map((s) => ({
        id: s.id,
        type: 'Supplier',
        title: s.name,
        meta: s.category,
        icon: Truck,
        route: `/suppliers/${s.id}`,
      }));

    const matchedSales = sales
      .filter((s) => s.id.toLowerCase().includes(q) || s.customerName.toLowerCase().includes(q))
      .slice(0, 3)
      .map((s) => ({
        id: s.id,
        type: 'Invoice',
        title: `${s.id} · ${s.customerName}`,
        meta: `${s.status} · ${formatMoney(calcSaleTotals(s).total)}`,
        icon: Receipt,
        route: '/sales',
      }));

    const matchedPayments = payments
      .filter(
        (p) =>
          p.id.toLowerCase().includes(q) ||
          p.partyName.toLowerCase().includes(q) ||
          (p.referenceId || '').toLowerCase().includes(q)
      )
      .slice(0, 3)
      .map((p) => ({
        id: p.id,
        type: 'Payment',
        title: `${p.id} · ${p.partyName}`,
        meta: `${p.paymentMethod} · ${p.status} · ${formatMoney(p.transactionAmount)}`,
        icon: CreditCard,
        route: '/payments/history',
      }));

    return [...matchedProducts, ...matchedCustomers, ...matchedSuppliers, ...matchedSales, ...matchedPayments];
  }, [searchQuery, products, customers, suppliers, sales, payments, formatMoney]);

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 sticky top-0 z-30">
      {/* Left: Mobile toggle + Global Search */}
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="relative flex-1" ref={searchRef}>
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchFocused(true);
            }}
            placeholder="Search products, invoices, customers, suppliers..."
            className="w-full h-9 pl-9 pr-12 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-500 transition-colors"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              Clear
            </button>
          ) : (
            <span className="hidden sm:inline-flex absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-400 border border-slate-200 bg-white px-1.5 py-0.5 rounded">
              ⌘K
            </span>
          )}

          {searchFocused && searchQuery.trim() && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden z-50">
              {searchResults.length === 0 ? (
                <div className="px-4 py-6 text-center">
                  <p className="text-xs font-medium text-slate-700">No matches for “{searchQuery}”</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Try searching by SKU, customer name, or invoice ID.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {searchResults.map((res) => {
                    const Icon = res.icon;
                    return (
                      <button
                        key={`${res.type}-${res.id}`}
                        type="button"
                        onClick={() => {
                          navigate(res.route);
                          setSearchFocused(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <div className="h-8 w-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 truncate">{res.title}</p>
                          <p className="text-[11px] text-slate-500 truncate">{res.meta}</p>
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {res.type}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Business Selector, Notifications, Profile */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Business selector */}
        <div className="relative" ref={bizRef}>
          <button
            type="button"
            onClick={() => setBizOpen((v) => !v)}
            className="flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-left transition-colors cursor-pointer"
          >
            <div className="h-6 w-6 rounded-md bg-slate-900 text-emerald-400 flex items-center justify-center shrink-0">
              <Building2 className="h-3.5 w-3.5" />
            </div>
            <div className="hidden md:block leading-tight">
              <p className="text-xs font-semibold text-slate-900 max-w-[140px] truncate">
                {activeBusiness.name}
              </p>
              <p className="text-[10px] text-slate-500">
                {activeBusiness.location} · {activeBusiness.currency}
              </p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          </button>

          {bizOpen && (
            <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-50">
              <div className="px-3 py-1.5 border-b border-slate-100">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Switch Business Entity
                </p>
              </div>
              {businesses.map((biz) => {
                const selected = biz.id === activeBusiness.id;
                return (
                  <button
                    key={biz.id}
                    type="button"
                    onClick={() => {
                      setActiveBusinessId(biz.id);
                      setBizOpen(false);
                      pushToast('Workspace Switched', `Active entity: ${biz.name} (${biz.currency})`);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{biz.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {biz.type} · {biz.currency}
                      </p>
                    </div>
                    {selected && <Check className="h-4 w-4 text-emerald-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Notification Bell */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            className="relative h-9 w-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-semibold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden z-50">
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="text-[11px] font-medium text-emerald-600 hover:text-emerald-700 cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      navigate(n.route);
                      setNotifOpen(false);
                    }}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                      n.unread ? 'bg-emerald-50/35' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                      {n.unread && <span className="h-2 w-2 rounded-full bg-emerald-500 mt-1 shrink-0" />}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{n.description}</p>
                    <p className="text-[10px] text-slate-400 mt-1">{n.time}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Menu */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            className="flex items-center gap-2 h-9 pl-1.5 pr-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <div className="h-7 w-7 rounded-full bg-[#0F172A] text-white text-xs font-semibold flex items-center justify-center">
              {userProfile.avatarInitials}
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <p className="text-xs font-semibold text-slate-900">{userProfile.name}</p>
              <p className="text-[10px] text-slate-500">Admin</p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400 hidden sm:block" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-50">
              <div className="px-3.5 py-2 border-b border-slate-100">
                <p className="text-xs font-semibold text-slate-900">{userProfile.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{userProfile.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigate('/settings');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <User className="h-3.5 w-3.5 text-slate-400" />
                <span>My Profile</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate('/settings');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 text-slate-400" />
                <span>Business Preferences</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  pushToast('Demo Session', 'Authentication is disabled in this frontend preview.');
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
