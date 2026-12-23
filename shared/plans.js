/**
 * Canonical subscription catalogue.
 * The API seeds `subscription_plans` from this file once. Existing database
 * prices, subscriptions, and payment history are preserved.
 *
 * Currently, all Business-tier features are unlocked on the Free plan and
 * across every registered workspace with no arbitrary application caps
 * (actual capacity is bounded by hosting and database infrastructure).
 */

export const FEATURE_LABELS = {
  sales: 'Sales and invoices',
  purchases: 'Purchase orders',
  inventory: 'Products and inventory',
  customers: 'Customer management',
  suppliers: 'Supplier management',
  expenses: 'Expenses',
  payments: 'Payments received and sent',
  reports: 'Basic reports',
  analytics: 'Advanced reports and analytics',
  export: 'Data export',
  staff: 'Staff accounts and roles',
  multiLocation: 'Multiple branches',
  pos: 'Point of sale and barcode',
  warehouses: 'Multiple warehouses',
  transfers: 'Stock transfers and alerts',
  audit: 'Audit log',
  consolidated: 'Consolidated business dashboard',
  advancedInventory: 'Advanced inventory controls',
};

export const ALL_FEATURES = {
  sales: true,
  purchases: true,
  inventory: true,
  customers: true,
  suppliers: true,
  expenses: true,
  payments: true,
  reports: true,
  analytics: true,
  export: true,
  staff: true,
  multiLocation: true,
  pos: true,
  warehouses: true,
  transfers: true,
  audit: true,
  consolidated: true,
  advancedInventory: true,
};

// Null means no arbitrary app-level cap; bounded only by infrastructure capacity.
export const UNLIMITED_LIMITS = {
  members: null,
  locations: null,
  warehouses: null,
  products: null,
};

export const PLANS = [
  {
    id: 'trial',
    name: 'Free',
    priceUsd: 0,
    interval: 'month',
    trialDays: 0,
    audience: 'Every registered workspace',
    description: 'Full access to every DukaanOS Business feature at $0. Scale freely with your infrastructure capacity and private tenant data.',
    popular: true,
    highlights: [
      'POS, barcode, sales, and invoices',
      'Products, inventory, and stock alerts',
      'Purchase orders and suppliers',
      'Customers, ledgers, expenses, and payments',
      'Reports, analytics, and data export',
      'Multiple branches and warehouses',
      'Staff roles, permissions, and audit log',
      'No arbitrary user, product, or record caps',
    ],
    features: { ...ALL_FEATURES },
    limits: { ...UNLIMITED_LIMITS },
  },
  {
    id: 'starter',
    name: 'Starter',
    priceUsd: 30,
    interval: 'month',
    trialDays: 0,
    audience: 'Small retail shops',
    description: 'Daily sales, stock, customers, and expenses. All Business features are currently unlocked on every workspace.',
    popular: false,
    highlights: [
      'All Business features unlocked',
      'Dashboard overview and sales',
      'Products, inventory, and stock alerts',
      'Customer and supplier management',
      'Expenses, payments, and reports',
      'No arbitrary user, product, or record caps',
    ],
    features: { ...ALL_FEATURES },
    limits: { ...UNLIMITED_LIMITS },
  },
  {
    id: 'growth',
    name: 'Growth',
    priceUsd: 60,
    interval: 'month',
    trialDays: 0,
    audience: 'Growing retailers and wholesalers',
    description: 'Purchasing, payments, warehouses, and analytics. All Business features are currently unlocked on every workspace.',
    popular: false,
    highlights: [
      'All Business features unlocked',
      'Point of sale and barcode',
      'Purchase orders and suppliers',
      'Customer and supplier ledgers',
      'Payments received and sent',
      'Multiple warehouses, transfers, and analytics',
    ],
    features: { ...ALL_FEATURES },
    limits: { ...UNLIMITED_LIMITS },
  },
  {
    id: 'business',
    name: 'Business',
    priceUsd: 100,
    interval: 'month',
    trialDays: 0,
    audience: 'Large shops, wholesalers, and distributors',
    description: 'Full suite including branches, staff roles, audit log, and consolidated business dashboard.',
    popular: false,
    highlights: [
      'All Business features included',
      'Multiple branches and warehouses',
      'Staff accounts and role permissions',
      'Advanced financial reporting',
      'Consolidated business dashboard',
      'Audit log and advanced inventory controls',
    ],
    features: { ...ALL_FEATURES },
    limits: { ...UNLIMITED_LIMITS },
  },
];

export function getPlan(planId) {
  return PLANS.find((plan) => plan.id === planId) || null;
}

export function formatPlanLimit(value) {
  if (value == null) return 'No app cap*';
  return String(value);
}
