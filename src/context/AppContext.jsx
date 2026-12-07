import React, { createContext, useContext, useMemo, useState } from 'react';
import {
  BUSINESSES,
  CURRENCIES,
  INITIAL_CUSTOMERS,
  INITIAL_EXPENSES,
  INITIAL_NOTIFICATIONS,
  INITIAL_PRODUCTS,
  INITIAL_PURCHASES,
  INITIAL_SALES,
  INITIAL_SUPPLIERS,
} from '../data/mockData';
import { INITIAL_PAYMENTS } from '../data/paymentMockData';

const AppContext = createContext(null);

export function calcSaleTotals(sale) {
  const subtotal = sale.items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
  const discount = Number(sale.discount || 0);
  const taxable = Math.max(0, subtotal - discount);
  const taxAmount = Math.round((taxable * (sale.taxRate || 0)) / 100);
  const total = taxable + taxAmount;
  return { subtotal, discount, taxAmount, total };
}

export function AppProvider({ children }) {
  const [businesses, setBusinesses] = useState(BUSINESSES);
  const [activeBusinessId, setActiveBusinessId] = useState(BUSINESSES[0].id);

  const [products, setProducts] = useState(INITIAL_PRODUCTS);
  const [customers, setCustomers] = useState(INITIAL_CUSTOMERS);
  const [suppliers, setSuppliers] = useState(INITIAL_SUPPLIERS);
  const [sales, setSales] = useState(INITIAL_SALES);
  const [purchases, setPurchases] = useState(INITIAL_PURCHASES);
  const [expenses, setExpenses] = useState(INITIAL_EXPENSES);
  const [payments, setPayments] = useState(INITIAL_PAYMENTS);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);

  const [userProfile, setUserProfile] = useState({
    name: 'Tariq Mahmood',
    role: 'Founder & Managing Director',
    email: 'tariq@dukaanos.io',
    phone: '+92 300 8451290',
    avatarInitials: 'TM',
  });

  const [appearance, setAppearance] = useState({
    density: 'comfortable',
    accentTheme: 'emerald',
    sidebarDefaultCollapsed: false,
    showCurrencyCode: false,
  });

  const [toasts, setToasts] = useState([]);

  const activeBusiness = useMemo(
    () => businesses.find((b) => b.id === activeBusinessId) || businesses[0],
    [businesses, activeBusinessId]
  );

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

  const pushToast = (title, description = '', tone = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, description, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  };

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const addSale = (newSale) => {
    const invoiceId = `INV-2026-${1049 + sales.length}`;
    const record = {
      ...newSale,
      id: invoiceId,
      date: newSale.date || new Date().toISOString().slice(0, 10),
    };
    setSales((prev) => [record, ...prev]);

    // Deduct stock locally and increment soldUnits
    setProducts((prev) =>
      prev.map((prod) => {
        const line = record.items.find((i) => i.productId === prod.id);
        if (!line) return prod;
        return {
          ...prod,
          stock: Math.max(0, prod.stock - line.qty),
          soldUnits: (prod.soldUnits || 0) + line.qty,
        };
      })
    );

    const { total } = calcSaleTotals(record);
    // Update customer purchase stats
    setCustomers((prev) =>
      prev.map((cust) => {
        if (cust.id !== record.customerId) return cust;
        const unpaidDelta = record.status === 'Paid' ? 0 : record.status === 'Partial' ? Math.round(total * 0.5) : total;
        return {
          ...cust,
          totalPurchases: cust.totalPurchases + total,
          outstandingBalance: cust.outstandingBalance + unpaidDelta,
          ordersCount: cust.ordersCount + 1,
          lastOrderDate: record.date,
        };
      })
    );

    pushToast('Sale Invoice Created', `${invoiceId} for ${record.customerName} recorded.`);
    return record;
  };

  const updateSaleStatus = (saleId, status) => {
    setSales((prev) => prev.map((s) => (s.id === saleId ? { ...s, status } : s)));
    pushToast('Invoice Updated', `${saleId} marked as ${status}.`);
  };

  const addPurchase = (newPurchase) => {
    const poId = `PO-2026-${410 + purchases.length}`;
    const record = {
      ...newPurchase,
      id: poId,
      date: newPurchase.date || new Date().toISOString().slice(0, 10),
    };
    setPurchases((prev) => [record, ...prev]);

    // Increase inventory stock
    setProducts((prev) =>
      prev.map((prod) => {
        const line = record.items.find((i) => i.productId === prod.id);
        if (!line) return prod;
        return {
          ...prod,
          stock: prod.stock + line.qty,
          purchasePrice: line.unitCost || prod.purchasePrice,
        };
      })
    );

    // Update supplier ledger
    setSuppliers((prev) =>
      prev.map((sup) => {
        if (sup.id !== record.supplierId) return sup;
        const payableDelta =
          record.paymentStatus === 'Paid'
            ? 0
            : record.paymentStatus === 'Partial'
              ? Math.round(record.totalCost * 0.5)
              : record.totalCost;
        return {
          ...sup,
          totalSupplied: sup.totalSupplied + record.totalCost,
          outstandingPayable: sup.outstandingPayable + payableDelta,
          lastPurchaseDate: record.date,
        };
      })
    );

    pushToast('Purchase Order Recorded', `${poId} added and inventory stock updated.`);
    return record;
  };

  const saveProduct = (productData) => {
    if (productData.id) {
      setProducts((prev) => prev.map((p) => (p.id === productData.id ? { ...p, ...productData } : p)));
      pushToast('Product Updated', `${productData.name} saved.`);
    } else {
      const created = {
        ...productData,
        id: `prod-${Date.now()}`,
        soldUnits: 0,
        status: 'Active',
      };
      setProducts((prev) => [created, ...prev]);
      pushToast('Product Added', `${created.name} added to inventory.`);
    }
  };

  const addCustomer = (customerData) => {
    const created = {
      ...customerData,
      id: `cust-${Date.now()}`,
      totalPurchases: Number(customerData.totalPurchases || 0),
      outstandingBalance: Number(customerData.outstandingBalance || 0),
      ordersCount: 0,
      lastOrderDate: new Date().toISOString().slice(0, 10),
    };
    setCustomers((prev) => [created, ...prev]);
    pushToast('Customer Added', `${created.name} added to directory.`);
    return created;
  };

  const applyBalanceAdjustment = (tx) => {
    if (tx.status !== 'Completed' || !tx.partyId) return;
    if (tx.direction === 'received' && tx.partyType === 'customer') {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === tx.partyId
            ? { ...c, outstandingBalance: Math.max(0, c.outstandingBalance - tx.transactionAmount) }
            : c
        )
      );
    }
    if (tx.direction === 'sent' && tx.partyType === 'supplier') {
      setSuppliers((prev) =>
        prev.map((s) =>
          s.id === tx.partyId
            ? { ...s, outstandingPayable: Math.max(0, s.outstandingPayable - tx.transactionAmount) }
            : s
        )
      );
    }
  };

  const recordPayment = (payload) => {
    const amount = Number(payload.transactionAmount || 0);
    if (amount <= 0) return null;
    const isReceived = payload.direction === 'received';
    const isCompleted = payload.status === 'Completed';
    const prefix = isReceived ? 'TXN-RCV' : 'TXN-SNT';
    const seq = 109 + payments.length;
    const tx = {
      ...payload,
      id: `${prefix}-2026-${seq}`,
      transactionAmount: amount,
      amountReceived: isReceived && isCompleted ? amount : 0,
      amountPaid: !isReceived && isCompleted ? amount : 0,
      date: payload.date || new Date().toISOString().slice(0, 10),
      time: payload.time || new Date().toTimeString().slice(0, 5),
    };

    setPayments((prev) => [tx, ...prev]);
    applyBalanceAdjustment(tx);

    pushToast(
      isReceived ? 'Payment Received Logged' : 'Outgoing Payment Logged',
      `${tx.id} (${formatMoney(amount)}) recorded as ${tx.status}.`
    );
    return tx;
  };

  const updatePaymentStatus = (paymentId, nextStatus) => {
    const target = payments.find((p) => p.id === paymentId);
    if (!target || target.status === nextStatus) return;

    const wasCompleted = target.status === 'Completed';
    const becomesCompleted = nextStatus === 'Completed';

    const updated = {
      ...target,
      status: nextStatus,
      amountReceived:
        target.direction === 'received' && becomesCompleted ? target.transactionAmount : 0,
      amountPaid:
        target.direction === 'sent' && becomesCompleted ? target.transactionAmount : 0,
    };

    setPayments((prev) => prev.map((p) => (p.id === paymentId ? updated : p)));
    if (!wasCompleted && becomesCompleted) {
      applyBalanceAdjustment(updated);
    }
    pushToast('Payment Status Updated', `${paymentId} marked as ${nextStatus}.`);
  };

  const recordCustomerPayment = (customerId, amount, options = {}) => {
    const numeric = Number(amount || 0);
    if (numeric <= 0) return null;
    const customer = customers.find((c) => c.id === customerId);
    return recordPayment({
      direction: 'received',
      partyType: 'customer',
      partyId: customerId,
      partyName: customer?.name || options.partyName || 'Customer',
      partyContact: customer?.phone || options.partyContact || '',
      linkedDocId: options.linkedDocId || '',
      transactionAmount: numeric,
      paymentMethod: options.paymentMethod || 'Bank Transfer',
      channelDetails: options.channelDetails || 'Direct Account Settlement',
      referenceId: options.referenceId || `REF-${Date.now().toString().slice(-6)}`,
      date: options.date,
      time: options.time,
      status: options.status || 'Completed',
      notes: options.notes || 'Recorded from customer account profile.',
      receipt: options.receipt || null,
    });
  };

  const addSupplier = (supplierData) => {
    const created = {
      ...supplierData,
      id: `sup-${Date.now()}`,
      totalSupplied: 0,
      outstandingPayable: Number(supplierData.outstandingPayable || 0),
      lastPurchaseDate: new Date().toISOString().slice(0, 10),
      rating: 4.8,
    };
    setSuppliers((prev) => [created, ...prev]);
    pushToast('Supplier Added', `${created.name} added to directory.`);
    return created;
  };

  const settleSupplierPayable = (supplierId, amount, options = {}) => {
    const numeric = Number(amount || 0);
    if (numeric <= 0) return null;
    const supplier = suppliers.find((s) => s.id === supplierId);
    return recordPayment({
      direction: 'sent',
      partyType: 'supplier',
      partyId: supplierId,
      partyName: supplier?.name || options.partyName || 'Supplier',
      partyContact: supplier?.phone || options.partyContact || '',
      linkedDocId: options.linkedDocId || '',
      transactionAmount: numeric,
      paymentMethod: options.paymentMethod || 'Bank Transfer',
      channelDetails: options.channelDetails || 'Supplier Settlement Transfer',
      referenceId: options.referenceId || `PAY-${Date.now().toString().slice(-6)}`,
      date: options.date,
      time: options.time,
      status: options.status || 'Completed',
      notes: options.notes || 'Recorded from supplier account profile.',
      receipt: options.receipt || null,
    });
  };

  const addExpense = (expenseData) => {
    const created = {
      ...expenseData,
      id: `EXP-${908 + expenses.length}`,
      date: expenseData.date || new Date().toISOString().slice(0, 10),
      status: 'Approved',
    };
    setExpenses((prev) => [created, ...prev]);
    pushToast('Expense Logged', `${created.title} (${formatMoney(created.amount)}) recorded.`);
    return created;
  };

  const updateBusinessSettings = (patch) => {
    setBusinesses((prev) => prev.map((b) => (b.id === activeBusinessId ? { ...b, ...patch } : b)));
    pushToast('Business Settings Saved', 'Updated store profile and tax configuration.');
  };

  const updateUserProfile = (patch) => {
    setUserProfile((prev) => ({ ...prev, ...patch }));
    pushToast('Profile Updated', 'Your personal account settings have been saved.');
  };

  const value = {
    businesses,
    activeBusiness,
    activeBusinessId,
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
    addPurchase,
    saveProduct,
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
