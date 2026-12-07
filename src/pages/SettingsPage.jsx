import React, { useEffect, useState } from 'react';
import { Building2, Coins, Percent, User, Palette, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CURRENCIES } from '../data/mockData';
import PageHeader from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import Button from '../components/ui/Button';

const TABS = [
  { id: 'business', label: 'Business Profile', icon: Building2 },
  { id: 'currency', label: 'Currency', icon: Coins },
  { id: 'tax', label: 'Tax Preferences', icon: Percent },
  { id: 'profile', label: 'User Profile', icon: User },
  { id: 'appearance', label: 'Appearance', icon: Palette },
];

export default function SettingsPage() {
  const {
    activeBusiness,
    updateBusinessSettings,
    userProfile,
    updateUserProfile,
    appearance,
    setAppearance,
    pushToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState('business');

  const [bizForm, setBizForm] = useState({ ...activeBusiness });
  const [profileForm, setProfileForm] = useState({ ...userProfile });

  useEffect(() => {
    setBizForm({ ...activeBusiness });
  }, [activeBusiness]);

  const handleSaveBiz = (e) => {
    e.preventDefault();
    updateBusinessSettings(bizForm);
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    const parts = profileForm.name.trim().split(/\s+/);
    const initials = parts.slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || 'U';
    updateUserProfile({ ...profileForm, avatarInitials: initials });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Configure business identity, currency formatting, tax rates, and workspace preferences"
      />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Settings Navigation */}
        <Card padding="p-2" className="space-y-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0F172A] text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </Card>

        {/* Content */}
        <div className="lg:col-span-3">
          {activeTab === 'business' && (
            <Card>
              <CardHeader
                title="Business Profile"
                subtitle="Details shown on invoices, purchase orders, and financial exports"
              />
              <form onSubmit={handleSaveBiz} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Business Name</label>
                    <input
                      type="text"
                      value={bizForm.name}
                      onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Industry / Type</label>
                    <input
                      type="text"
                      value={bizForm.type}
                      onChange={(e) => setBizForm({ ...bizForm, type: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Business Email</label>
                    <input
                      type="email"
                      value={bizForm.email}
                      onChange={(e) => setBizForm({ ...bizForm, email: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                    <input
                      type="text"
                      value={bizForm.phone}
                      onChange={(e) => setBizForm({ ...bizForm, phone: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Registered Address</label>
                    <input
                      type="text"
                      value={bizForm.address}
                      onChange={(e) => setBizForm({ ...bizForm, address: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-2">
                  <Button type="submit">Save Business Profile</Button>
                </div>
              </form>
            </Card>
          )}

          {activeTab === 'currency' && (
            <Card>
              <CardHeader
                title="Currency & Number Formatting"
                subtitle="Changing the active currency immediately recalculates dashboard & ledger amounts"
              />
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {Object.values(CURRENCIES).map((cur) => {
                    const selected = activeBusiness.currency === cur.code;
                    return (
                      <button
                        key={cur.code}
                        type="button"
                        onClick={() => updateBusinessSettings({ currency: cur.code })}
                        className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-emerald-500 bg-emerald-50/50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{cur.name}</p>
                          <p className="text-xs text-slate-500">Symbol: {cur.symbol.trim()}</p>
                        </div>
                        {selected && (
                          <div className="h-6 w-6 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                            <Check className="h-3.5 w-3.5" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 cursor-pointer">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Display ISO Currency Code</p>
                    <p className="text-[11px] text-slate-500">
                      Show e.g. “PKR 1,490” instead of “Rs 1,490”
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={appearance.showCurrencyCode}
                    onChange={(e) => {
                      setAppearance({ ...appearance, showCurrencyCode: e.target.checked });
                      pushToast('Formatting Updated', 'Currency display preference saved.');
                    }}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
              </div>
            </Card>
          )}

          {activeTab === 'tax' && (
            <Card>
              <CardHeader
                title="Tax Preferences"
                subtitle="Default sales tax / VAT applied to newly created invoices"
              />
              <form onSubmit={handleSaveBiz} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tax Registration / NTN
                    </label>
                    <input
                      type="text"
                      value={bizForm.taxId}
                      onChange={(e) => setBizForm({ ...bizForm, taxId: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Default Sales Tax Rate (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={bizForm.taxRate}
                      onChange={(e) => setBizForm({ ...bizForm, taxRate: Number(e.target.value) })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Fiscal Year Start
                    </label>
                    <select
                      value={bizForm.fiscalYearStart}
                      onChange={(e) => setBizForm({ ...bizForm, fiscalYearStart: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="January">January</option>
                      <option value="April">April</option>
                      <option value="July">July</option>
                    </select>
                  </div>
                </div>
                <div className="flex justify-end pt-2">
                  <Button type="submit">Save Tax Settings</Button>
                </div>
              </form>
            </Card>
          )}

          {activeTab === 'profile' && (
            <Card>
              <CardHeader
                title="User Profile"
                subtitle="Manage your personal display name and contact preferences"
              />
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="flex items-center gap-4 pb-2">
                  <div className="h-14 w-14 rounded-full bg-[#0F172A] text-white text-lg font-bold flex items-center justify-center">
                    {userProfile.avatarInitials}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{userProfile.name}</p>
                    <p className="text-xs text-slate-500">{userProfile.role}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      value={profileForm.name}
                      onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Role / Title</label>
                    <input
                      type="text"
                      value={profileForm.role}
                      onChange={(e) => setProfileForm({ ...profileForm, role: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={profileForm.email}
                      onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="text"
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-2">
                  <Button type="submit">Update Profile</Button>
                </div>
              </form>
            </Card>
          )}

          {activeTab === 'appearance' && (
            <Card>
              <CardHeader
                title="Appearance & Layout Density"
                subtitle="Customize spacing and workspace density"
              />
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">Interface Density</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { id: 'comfortable', title: 'Comfortable', desc: 'Balanced whitespace for daily executive review' },
                      { id: 'compact', title: 'Compact', desc: 'Tighter padding for high-density ledger views' },
                    ].map((opt) => {
                      const active = appearance.density === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setAppearance({ ...appearance, density: opt.id });
                            pushToast('Appearance Updated', `Switched to ${opt.title} density.`);
                          }}
                          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-emerald-500 bg-emerald-50/50'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <p className="text-sm font-semibold text-slate-900">{opt.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
