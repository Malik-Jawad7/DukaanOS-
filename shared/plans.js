/**
 * Canonical subscription catalogue (PKR).
 * The API seeds `subscription_plans` from this file on startup. Existing
 * database subscriptions and payment history are preserved.
 *
 * Feature access is enforced on both frontend and backend from these flags.
 * Arbitrary record/user/product caps remain null (bounded by infrastructure).
 */

export const SUBSCRIPTION_CURRENCY = 'PKR';
export const MANUAL_PAYMENT_RECEIVER = '03311367234';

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

export const STARTER_FEATURES = {
  sales: true,
  purchases: false,
  inventory: true,
  customers: true,
  suppliers: false,
  expenses: false,
  payments: false,
  reports: true,
  analytics: false,
  export: false,
  staff: false,
  multiLocation: false,
  pos: false,
  warehouses: false,
  transfers: false,
  audit: false,
  consolidated: false,
  advancedInventory: false,
};

export const GROWTH_FEATURES = {
  ...STARTER_FEATURES,
  pos: true,
  purchases: true,
  suppliers: true,
  expenses: true,
  payments: true,
  analytics: true,
  export: true,
  warehouses: true,
  transfers: true,
};

// Null means no arbitrary app-level cap; bounded only by infrastructure capacity.
export const UNLIMITED_LIMITS = {
  members: null,
  locations: null,
  warehouses: null,
  products: null,
};

export function formatPkr(amount) {
  const num = Number(amount || 0);
  return `PKR ${num.toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
}

export const PLANS = [
  {
    id: 'trial',
    name: 'Free',
    pricePkr: 0,
    currency: SUBSCRIPTION_CURRENCY,
    interval: 'month',
    trialDays: 0,
    audience: 'Every registered workspace',
    description: 'All features unlocked at PKR 0, including every Business module and private tenant data.',
    popular: true,
    highlights: [
      'All Business features unlocked',
      'POS, barcode, sales, and invoices',
      'Products, inventory, and stock alerts',
      'Purchase orders and suppliers',
      'Customers, ledgers, expenses, and payments',
      'Reports, advanced analytics, and export',
      'Multiple branches and warehouses',
      'Staff roles, permissions, and audit log',
    ],
    features: { ...ALL_FEATURES },
    limits: { ...UNLIMITED_LIMITS },
  },
  {
    id: 'starter',
    name: 'Starter',
    pricePkr: 1500,
    currency: SUBSCRIPTION_CURRENCY,
    interval: 'month',
    trialDays: 0,
    audience: 'Small retail shops',
    description: 'Essential day-to-day tools: dashboard, products, inventory, sales, customers, and basic reports.',
    popular: false,
    highlights: [
      'Dashboard overview',
      'Products and inventory',
      'Basic sales and invoices',
      'Customer management',
      'Basic reports',
    ],
    features: { ...STARTER_FEATURES },
    limits: { ...UNLIMITED_LIMITS },
  },
  {
    id: 'growth',
    name: 'Growth',
    pricePkr: 2000,
    currency: SUBSCRIPTION_CURRENCY,
    interval: 'month',
    trialDays: 0,
    audience: 'Growing retailers and wholesalers',
    description: 'Everything in Starter plus POS, barcode, purchases, suppliers, payments, advanced reports, warehouses, and stock transfers.',
    popular: false,
    highlights: [
      'Everything in Starter',
      'Point of sale and barcode',
      'Purchases and suppliers',
      'Payments received and sent',
      'Expenses tracking',
      'Advanced reports and data export',
      'Multiple warehouses and stock transfers',
    ],
    features: { ...GROWTH_FEATURES },
    limits: { ...UNLIMITED_LIMITS },
  },
  {
    id: 'business',
    name: 'Business',
    pricePkr: 3000,
    currency: SUBSCRIPTION_CURRENCY,
    interval: 'month',
    trialDays: 0,
    audience: 'Large shops, wholesalers, and distributors',
    description: 'All features unlocked, including multiple branches, staff roles, permissions, audit log, and advanced analytics.',
    popular: false,
    highlights: [
      'Everything in Growth',
      'Multiple branches',
      'Staff accounts and role permissions',
      'Audit log',
      'Advanced analytics and reporting',
      'Consolidated business dashboard',
      'Advanced inventory controls',
    ],
    features: { ...ALL_FEATURES },
    limits: { ...UNLIMITED_LIMITS },
  },
];

export function getPlan(planId) {
  return PLANS.find((plan) => plan.id === planId) || null;
}

/** Lowest paid tier that unlocks a given feature (for upgrade prompts). */
export function requiredPlanForFeature(feature) {
  if (!feature || STARTER_FEATURES[feature]) return 'starter';
  if (GROWTH_FEATURES[feature]) return 'growth';
  return 'business';
}

export function requiredPlanLabel(feature) {
  const id = requiredPlanForFeature(feature);
  if (id === 'starter') return 'Starter (PKR 1,500/mo)';
  if (id === 'growth') return 'Growth (PKR 2,000/mo)';
  return 'Business (PKR 3,000/mo)';
}

export function formatPlanLimit(value) {
  if (value == null) return 'No app cap*';
  return String(value);
}
