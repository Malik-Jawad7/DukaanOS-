import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CURRENCIES } from '../data/mockData';
import { api } from '../lib/api';

const AppContext = createContext(null);

const FALLBACK_BUSINESS = {
  id: '',
  name: 'Workspace',
  type: '',
  location: '',
  currency: 'PKR',
  taxRate: 0,
  taxId: '',
  phone: '',
  email: '',
  address: '',
  fiscalYearStart: 'January',
  cashBalance: 0,
  country: '',
  language: 'en',
  isDemo: false,
  onboardingCompleted: false,
};

export function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function calcSaleTotals(sale) {
  const subtotal = (sale.items || []).reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
  const discount = Number(sale.discount || 0);
  const taxable = Math.max(0, subtotal - discount);
  const taxAmount = Math.round((taxable * (sale.taxRate || 0)) / 100);
  return { subtotal, discount, taxAmount, total: taxable + taxAmount };
}

function profileFrom(user, membership) {
  return {
    name: user?.fullName || 'Account',
    role: membership?.role || 'owner',
    email: user?.email || '',
    phone: user?.phone || '',
    avatarInitials: user?.avatarInitials || 'U',
  };
}

export function AppProvider({ children }) {
  const [auth, setAuth] = useState({ checked: false, user: null });
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [businesses, setBusinesses] = useState([]);
  const [activeBusiness, setActiveBusiness] = useState(FALLBACK_BUSINESS);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [sales, setSales] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [payments, setPayments] = useState([]);
  const [movements, setMovements] = useState([]);
  const [reads, setReads] = useState({});
  const [userProfile, setUserProfile] = useState(profileFrom(null));
  const [appearance, setAppearanceState] = useState({
    density: 'comfortable',
    accentTheme: 'emerald',
    sidebarDefaultCollapsed: false,
    showCurrencyCode: false,
  });
  const [toasts, setToasts] = useState([]);
  const sessionEpoch = useRef(0);

  const pushToast = (title, description = '', tone = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, description, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 3600);
  };

  const dismissToast = (id) => setToasts((prev) => prev.filter((toast) => toast.id !== id));

  const applyWorkspace = (workspace) => {
    setAuth((current) => ({
      ...current,
      checked: true,
      user: workspace.user,
      organization: workspace.organization,
      organizations: workspace.organizations,
      membership: workspace.membership,
      subscription: workspace.subscription,
      entitlements: workspace.entitlements || {},
      limits: workspace.limits || {},
      accessMode: workspace.accessMode,
      plansUnlocked: Boolean(workspace.plansUnlocked),
      workspacePagination: workspace.pagination || null,
      payments: workspace.payments,
      error: null,
    }));
    setBusinesses(workspace.organizations || []);
    setActiveBusiness(workspace.organization || FALLBACK_BUSINESS);
    setProducts(workspace.products || []);
    setCustomers(workspace.customers || []);
    setSuppliers(workspace.suppliers || []);
    setSales(workspace.sales || []);
    setPurchases(workspace.purchases || []);
    setExpenses(workspace.expenses || []);
    setPayments(workspace.payments || []);
    setMovements(workspace.movements || []);
    setAppearanceState(workspace.appearance || appearance);
    setUserProfile(profileFrom(workspace.user, workspace.membership));
    setWorkspaceReady(true);
  };

  const clearWorkspace = () => {
    setBusinesses([]);
    setActiveBusiness(FALLBACK_BUSINESS);
    setProducts([]);
    setCustomers([]);
    setSuppliers([]);
    setSales([]);
    setPurchases([]);
    setExpenses([]);
    setPayments([]);
    setMovements([]);
    setUserProfile(profileFrom(null));
  };

  const refreshSession = async () => {
    const epoch = ++sessionEpoch.current;
    const session = await api('/api/session');
    if (epoch !== sessionEpoch.current) return session;
    if (!session.user || !session.user.emailVerified) {
      clearWorkspace();
      setAuth({ checked: true, user: session.user || null, payments: session.payments, error: null });
      setWorkspaceReady(true);
      return session;
    }
    clearWorkspace();
    setWorkspaceReady(false);
    setAuth({ checked: true, ...session, error: null });
    setUserProfile(profileFrom(session.user, session.membership));
    if (session.organization && session.accessMode !== 'blocked') {
      const workspace = await api('/api/workspace');
      if (epoch !== sessionEpoch.current) return session;
      if (workspace.user?.id !== session.user.id || workspace.organization?.id !== session.organization?.id) {
        clearWorkspace();
        setAuth({ checked: true, user: null, error: 'The workspace did not match this session.' });
        setWorkspaceReady(true);
        return { user: null };
      }
      applyWorkspace(workspace);
    } else {
      setActiveBusiness(session.organization || FALLBACK_BUSINESS);
      setBusinesses(session.organizations || []);
      setWorkspaceReady(true);
    }
    return session;
  };

  useEffect(() => {
    let cancelled = false;
    refreshSession()
      .catch((error) => {
        if (!cancelled) setAuth({ checked: true, user: null, error: error.message });
      });
    return () => {
      cancelled = true;
    };
    // Session is loaded once when the app starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currencyMeta = CURRENCIES[activeBusiness.currency] || CURRENCIES.PKR;

  const formatMoney = (amountInBase, compact = false) => {
    const converted = Number(amountInBase || 0) * currencyMeta.rateFromBase;
    const abs = Math.abs(converted);
    const sign = converted < 0 ? '-' : '';
    const prefix = appearance.showCurrencyCode ? `${currencyMeta.code} ` : currencyMeta.symbol;
    if (compact) {
      if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M`;
      if (abs >= 1_000) return `${sign}${prefix}${(abs / 1_000).toFixed(1)}k`;
    }
    const decimals = activeBusiness.currency === 'PKR' ? 0 : 2;
    return `${sign}${prefix}${abs.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  };

  const notifications = useMemo(() => {
    const items = [];
    products.forEach((product) => {
      if (product.stock <= 0) {
        items.push({
          id: `out-${product.id}`,
          title: 'Out of stock',
          description: `${product.name} has no units left.`,
          type: 'danger',
          route: '/inventory',
        });
      } else if (product.stock <= product.minStock) {
        items.push({
          id: `low-${product.id}`,
          title: 'Low stock',
          description: `${product.name} has ${product.stock} ${product.unit || 'units'} left.`,
          type: 'warning',
          route: '/inventory',
        });
      }
    });
    sales.filter((sale) => sale.status !== 'Paid').slice(0, 3).forEach((sale) => {
      items.push({
        id: `sale-${sale.id}`,
        title: 'Open invoice',
        description: `${sale.id} for ${sale.customerName} is ${sale.status}.`,
        type: 'warning',
        route: '/sales',
      });
    });
    return items.slice(0, 6).map((item) => ({ ...item, unread: !reads[item.id] }));
  }, [products, sales, reads]);

  const markAllNotificationsRead = () => {
    setReads((prev) => {
      const next = { ...prev };
      notifications.forEach((item) => {
        next[item.id] = true;
      });
      return next;
    });
  };

  const fail = (error, title) => {
    pushToast(title, error.message, 'error');
    return null;
  };

  const signOut = async () => {
    sessionEpoch.current += 1;
    clearWorkspace();
    setAuth({ checked: true, user: null });
    setWorkspaceReady(true);
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  };

  const setActiveBusinessId = async (organizationId) => {
    try {
      const workspace = await api('/api/session/organization', { method: 'POST', body: { organizationId } });
      applyWorkspace(workspace);
      pushToast('Workspace switched', workspace.organization?.name || 'Active workspace updated.');
    } catch (error) {
      fail(error, 'Could not switch workspace');
    }
  };

  const addSale = async (draft) => {
    try {
      const data = await api('/api/sales', { method: 'POST', body: draft });
      setSales((prev) => [data.sale, ...prev.filter((sale) => sale.id !== data.sale.id)]);
      setProducts(data.products);
      setCustomers(data.customers);
      if (data.movements) setMovements(data.movements);
      pushToast('Sale invoice created', `${data.sale.id} for ${data.sale.customerName} recorded.`);
      return data.sale;
    } catch (error) {
      return fail(error, 'Could not save the sale');
    }
  };

  const updateSaleStatus = async (saleId, status) => {
    try {
      const data = await api(`/api/sales/${saleId}`, { method: 'PATCH', body: { status } });
      setSales((prev) => prev.map((sale) => (sale.id === saleId ? data.sale : sale)));
      if (data.customers) setCustomers(data.customers);
      if (data.movements) setMovements(data.movements);
      pushToast('Invoice updated', `${saleId} marked as ${status}.`);
      return data.sale;
    } catch (error) {
      return fail(error, 'Could not update the invoice');
    }
  };

  const returnSale = async (saleId, reason) => {
    try {
      const data = await api(`/api/sales/${saleId}/return`, { method: 'POST', body: { reason } });
      setSales((prev) => prev.map((sale) => (sale.id === saleId ? data.sale : sale)));
      setProducts(data.products);
      setCustomers(data.customers);
      if (data.movements) setMovements(data.movements);
      pushToast(data.alreadyReturned ? 'Return already recorded' : 'Sale returned', `${saleId} stock was restored once.`);
      return data.sale;
    } catch (error) {
      return fail(error, 'Could not return the sale');
    }
  };

  const addPurchase = async (draft) => {
    try {
      const data = await api('/api/purchases', { method: 'POST', body: draft });
      setPurchases((prev) => [data.purchase, ...prev]);
      setProducts(data.products);
      setSuppliers(data.suppliers);
      if (data.movements) setMovements(data.movements);
      pushToast(
        'Purchase order recorded',
        data.purchase.stockReceived ? `${data.purchase.id} added and stock updated.` : `${data.purchase.id} saved. Stock changes when the goods are received.`
      );
      return data.purchase;
    } catch (error) {
      return fail(error, 'Could not save the purchase');
    }
  };

  const receivePurchase = async (purchaseId) => {
    try {
      const data = await api(`/api/purchases/${purchaseId}/receive`, { method: 'POST', body: {} });
      setPurchases((prev) => prev.map((row) => (row.id === purchaseId ? data.purchase : row)));
      setProducts(data.products);
      if (data.movements) setMovements(data.movements);
      pushToast(data.alreadyReceived ? 'Goods already received' : 'Goods received', `${purchaseId} stock was updated once.`);
      return data.purchase;
    } catch (error) {
      return fail(error, 'Could not receive the purchase');
    }
  };

  const returnPurchase = async (purchaseId, reason) => {
    try {
      const data = await api(`/api/purchases/${purchaseId}/return`, { method: 'POST', body: { reason } });
      setPurchases((prev) => prev.map((row) => (row.id === purchaseId ? data.purchase : row)));
      setProducts(data.products);
      if (data.suppliers) setSuppliers(data.suppliers);
      if (data.movements) setMovements(data.movements);
      pushToast(data.alreadyReturned ? 'Return already recorded' : 'Purchase returned', `${purchaseId} was returned once.`);
      return data.purchase;
    } catch (error) {
      return fail(error, 'Could not return the purchase');
    }
  };

  const adjustStock = async ({ productId, delta, reason }) => {
    try {
      const data = await api('/api/inventory/adjust', { method: 'POST', body: { productId, delta, reason } });
      setProducts(data.products);
      pushToast('Stock adjusted', 'The on-hand quantity now matches the count.');
      return data.products;
    } catch (error) {
      return fail(error, 'Could not adjust stock');
    }
  };

  const saveProduct = async (productData) => {
    try {
      const data = productData.id
        ? await api(`/api/products/${productData.id}`, { method: 'PATCH', body: productData })
        : await api('/api/products', { method: 'POST', body: productData });
      setProducts(data.products);
      pushToast(productData.id ? 'Product updated' : 'Product added', productData.name);
      return data.products;
    } catch (error) {
      return fail(error, 'Could not save the product');
    }
  };

  const addCustomer = async (customerData) => {
    try {
      const data = await api('/api/customers', { method: 'POST', body: customerData });
      setCustomers((prev) => [data.customer, ...prev]);
      pushToast('Customer added', `${data.customer.name} added to this workspace.`);
      return data.customer;
    } catch (error) {
      return fail(error, 'Could not add the customer');
    }
  };

  const addSupplier = async (supplierData) => {
    try {
      const data = await api('/api/suppliers', { method: 'POST', body: supplierData });
      setSuppliers((prev) => [data.supplier, ...prev]);
      pushToast('Supplier added', `${data.supplier.name} added to this workspace.`);
      return data.supplier;
    } catch (error) {
      return fail(error, 'Could not add the supplier');
    }
  };

  const recordPayment = async (payload) => {
    try {
      const data = await api('/api/payments', { method: 'POST', body: payload });
      setPayments((prev) => [data.payment, ...prev]);
      setCustomers(data.customers);
      setSuppliers(data.suppliers);
      pushToast(
        payload.direction === 'received' ? 'Payment received logged' : 'Outgoing payment logged',
        `${data.payment.id} recorded as ${data.payment.status}.`
      );
      return data.payment;
    } catch (error) {
      return fail(error, 'Could not record the payment');
    }
  };

  const updatePaymentStatus = async (paymentId, nextStatus) => {
    try {
      const data = await api(`/api/payments/${paymentId}`, { method: 'PATCH', body: { status: nextStatus } });
      setPayments((prev) => prev.map((payment) => (payment.id === paymentId ? data.payment : payment)));
      setCustomers(data.customers);
      setSuppliers(data.suppliers);
      pushToast('Payment status updated', `${paymentId} marked as ${nextStatus}.`);
    } catch (error) {
      fail(error, 'Could not update the payment');
    }
  };

  const recordCustomerPayment = (customerId, amount, options = {}) => {
    const customer = customers.find((item) => item.id === customerId);
    return recordPayment({
      direction: 'received',
      partyType: 'customer',
      partyId: customerId,
      partyName: customer?.name || options.partyName || 'Customer',
      partyContact: customer?.phone || options.partyContact || '',
      linkedDocId: options.linkedDocId || '',
      transactionAmount: Number(amount || 0),
      paymentMethod: options.paymentMethod || 'Bank Transfer',
      channelDetails: options.channelDetails || 'Direct account settlement',
      referenceId: options.referenceId || `REF-${Date.now().toString().slice(-6)}`,
      date: options.date,
      time: options.time,
      status: options.status || 'Completed',
      notes: options.notes || 'Recorded from the customer profile.',
      receipt: options.receipt || null,
    });
  };

  const settleSupplierPayable = (supplierId, amount, options = {}) => {
    const supplier = suppliers.find((item) => item.id === supplierId);
    return recordPayment({
      direction: 'sent',
      partyType: 'supplier',
      partyId: supplierId,
      partyName: supplier?.name || options.partyName || 'Supplier',
      partyContact: supplier?.phone || options.partyContact || '',
      linkedDocId: options.linkedDocId || '',
      transactionAmount: Number(amount || 0),
      paymentMethod: options.paymentMethod || 'Bank Transfer',
      channelDetails: options.channelDetails || 'Supplier settlement',
      referenceId: options.referenceId || `PAY-${Date.now().toString().slice(-6)}`,
      date: options.date,
      time: options.time,
      status: options.status || 'Completed',
      notes: options.notes || 'Recorded from the supplier profile.',
      receipt: options.receipt || null,
    });
  };

  const addExpense = async (expenseData) => {
    try {
      const data = await api('/api/expenses', { method: 'POST', body: expenseData });
      setExpenses((prev) => [data.expense, ...prev]);
      pushToast('Expense logged', `${data.expense.title} recorded.`);
      return data.expense;
    } catch (error) {
      return fail(error, 'Could not save the expense');
    }
  };

  const updateBusinessSettings = async (patch) => {
    try {
      const data = await api('/api/settings', { method: 'PATCH', body: { business: patch } });
      setActiveBusiness((current) => ({ ...current, ...data.business }));
      setBusinesses((prev) => prev.map((business) => (business.id === data.business.id ? { ...business, ...data.business } : business)));
      pushToast('Business settings saved', 'This workspace profile was updated.');
    } catch (error) {
      fail(error, 'Could not save settings');
    }
  };

  const updateUserProfile = async (patch) => {
    try {
      const data = await api('/api/account', { method: 'PATCH', body: { fullName: patch.name, phone: patch.phone } });
      setUserProfile(profileFrom(data.user, auth.membership));
      setAuth((current) => ({ ...current, user: data.user }));
      pushToast('Profile updated', 'Your account details were saved.');
    } catch (error) {
      fail(error, 'Could not update your profile');
    }
  };

  const setAppearance = (next) => {
    setAppearanceState(next);
    api('/api/settings', { method: 'PATCH', body: { appearance: next } }).catch((error) => {
      pushToast('Appearance was not saved', error.message, 'error');
    });
  };

  const value = {
    auth,
    workspaceReady,
    refreshSession,
    signOut,
    entitlements: auth.entitlements || {},
    planFeatures: auth.planFeatures || {},
    accessMode: auth.accessMode || 'none',
    plansUnlocked: Boolean(auth.plansUnlocked),
    workspacePagination: auth.workspacePagination || null,
    subscription: auth.subscription || null,
    businesses,
    activeBusiness,
    activeBusinessId: activeBusiness.id,
    setActiveBusinessId,
    currencyMeta,
    formatMoney,
    products,
    customers,
    suppliers,
    sales,
    purchases,
    expenses,
    payments,
    movements,
    notifications,
    markAllNotificationsRead,
    userProfile,
    updateUserProfile,
    appearance,
    setAppearance,
    toasts,
    pushToast,
    dismissToast,
    addSale,
    updateSaleStatus,
    returnSale,
    addPurchase,
    receivePurchase,
    returnPurchase,
    saveProduct,
    adjustStock,
    addCustomer,
    recordPayment,
    updatePaymentStatus,
    recordCustomerPayment,
    addSupplier,
    settleSupplierPayable,
    addExpense,
    updateBusinessSettings,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
