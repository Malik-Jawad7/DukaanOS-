-- DukaanOS local schema. Every business row carries organization_id.
-- The HTTP API is the enforcement boundary for this SQLite database.
-- supabase/migrations has the PostgreSQL equivalent with row level security.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  email_verified_at TEXT,
  is_platform_admin INTEGER NOT NULL DEFAULT 0,
  signup_draft TEXT,
  phone TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  full_name TEXT NOT NULL,
  phone TEXT,
  avatar_initials TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  active_organization_id TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  business_type TEXT,
  address TEXT,
  country TEXT,
  currency TEXT NOT NULL DEFAULT 'PKR',
  phone TEXT,
  financial_year TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  tax_rate REAL NOT NULL DEFAULT 0,
  tax_id TEXT,
  email TEXT,
  location TEXT,
  cash_balance REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organization_members (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'staff', 'viewer')),
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  billing_interval TEXT NOT NULL,
  trial_days INTEGER NOT NULL DEFAULT 0,
  audience TEXT,
  description TEXT,
  popular INTEGER NOT NULL DEFAULT 0,
  highlights_json TEXT NOT NULL,
  features_json TEXT NOT NULL,
  limits_json TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id),
  plan_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled', 'expired', 'pending_payment')),
  trial_start TEXT,
  trial_end TEXT,
  billing_start TEXT,
  next_billing_date TEXT,
  expires_at TEXT,
  payment_status TEXT,
  renewal_status TEXT,
  scheduled_plan_id TEXT,
  provider TEXT,
  provider_customer_ref TEXT,
  provider_subscription_ref TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trial_claims (
  email TEXT PRIMARY KEY,
  user_id TEXT,
  organization_id TEXT,
  claimed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscription_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  subscription_id TEXT,
  event_type TEXT NOT NULL,
  payload_json TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_payments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  subscription_id TEXT,
  plan_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
  mode TEXT NOT NULL,
  provider TEXT,
  provider_reference TEXT,
  created_at TEXT NOT NULL,
  confirmed_at TEXT
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  category TEXT,
  sku TEXT NOT NULL,
  barcode TEXT,
  purchase_price REAL NOT NULL DEFAULT 0,
  selling_price REAL NOT NULL DEFAULT 0,
  unit TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, sku)
);

CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  product_id TEXT NOT NULL UNIQUE REFERENCES products(id),
  stock REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  sold_units REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_adjustments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  delta REAL NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  city TEXT,
  address TEXT,
  total_purchases REAL NOT NULL DEFAULT 0,
  outstanding_balance REAL NOT NULL DEFAULT 0,
  credit_limit REAL NOT NULL DEFAULT 0,
  orders_count INTEGER NOT NULL DEFAULT 0,
  last_order_date TEXT,
  segment TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  city TEXT,
  category TEXT,
  total_supplied REAL NOT NULL DEFAULT 0,
  outstanding_payable REAL NOT NULL DEFAULT 0,
  lead_time_days INTEGER NOT NULL DEFAULT 0,
  payment_terms TEXT,
  last_purchase_date TEXT,
  rating REAL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  date TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT,
  items_json TEXT NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  tax_rate REAL NOT NULL DEFAULT 0,
  payment_method TEXT,
  status TEXT NOT NULL,
  subtotal REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  date TEXT NOT NULL,
  supplier_id TEXT,
  supplier_name TEXT,
  items_json TEXT NOT NULL,
  total_cost REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  date TEXT NOT NULL,
  category TEXT,
  title TEXT NOT NULL,
  vendor TEXT,
  payment_method TEXT,
  amount REAL NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  direction TEXT NOT NULL,
  party_type TEXT,
  party_id TEXT,
  party_name TEXT,
  party_contact TEXT,
  linked_doc_id TEXT,
  transaction_amount REAL NOT NULL,
  amount_received REAL NOT NULL DEFAULT 0,
  amount_paid REAL NOT NULL DEFAULT 0,
  payment_method TEXT,
  channel_details TEXT,
  reference_id TEXT,
  date TEXT NOT NULL,
  time TEXT,
  status TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_receipts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  payment_id TEXT NOT NULL REFERENCES payments(id),
  file_name TEXT,
  file_size INTEGER,
  mime_type TEXT,
  uploaded_at TEXT
);

CREATE TABLE IF NOT EXISTS business_settings (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id),
  density TEXT NOT NULL DEFAULT 'comfortable',
  accent_theme TEXT NOT NULL DEFAULT 'emerald',
  sidebar_collapsed INTEGER NOT NULL DEFAULT 0,
  show_currency_code INTEGER NOT NULL DEFAULT 0,
  locations_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS document_returns (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  kind TEXT NOT NULL CHECK (kind IN ('sale', 'purchase')),
  source_id TEXT NOT NULL,
  items_json TEXT NOT NULL,
  amount REAL NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, kind, source_id)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  idem_key TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, idem_key)
);

CREATE INDEX IF NOT EXISTS idx_adjustments_org ON inventory_adjustments(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_returns_org ON document_returns(organization_id, source_id);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_members_user ON organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_members_org ON organization_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_products_org ON products(organization_id);
CREATE INDEX IF NOT EXISTS idx_inventory_org ON inventory(organization_id);
CREATE INDEX IF NOT EXISTS idx_customers_org ON customers(organization_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_org ON suppliers(organization_id);
CREATE INDEX IF NOT EXISTS idx_sales_org ON sales(organization_id);
CREATE INDEX IF NOT EXISTS idx_purchases_org ON purchases(organization_id);
CREATE INDEX IF NOT EXISTS idx_expenses_org ON expenses(organization_id);
CREATE INDEX IF NOT EXISTS idx_payments_org ON payments(organization_id);
CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS warehouse_stock (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  product_id TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0,
  UNIQUE (warehouse_id, product_id)
);

CREATE TABLE IF NOT EXISTS stock_transfers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  product_id TEXT NOT NULL,
  from_warehouse_id TEXT NOT NULL,
  to_warehouse_id TEXT NOT NULL,
  qty INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  location TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS manual_payment_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  subscription_id TEXT,
  plan_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  expected_amount REAL,
  expected_currency TEXT NOT NULL DEFAULT 'USD',
  reported_amount REAL,
  reported_currency TEXT NOT NULL DEFAULT 'USD',
  exchange_rate_used REAL,
  amount_status TEXT NOT NULL DEFAULT 'exact',
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'otp_pending', 'completed')),
  reference_id TEXT NOT NULL,
  sender_name TEXT,
  sender_account TEXT,
  recipient_entered TEXT,
  payment_date TEXT,
  receipt_status_claimed INTEGER NOT NULL DEFAULT 0,
  receipt_name TEXT,
  receipt_mime TEXT,
  receipt_data TEXT,
  system_flags_json TEXT NOT NULL DEFAULT '[]',
  admin_flags_json TEXT NOT NULL DEFAULT '[]',
  admin_notes TEXT,
  verification_checks_json TEXT,
  rejection_reason TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  otp_hash TEXT,
  otp_expires_at TEXT,
  otp_attempts INTEGER NOT NULL DEFAULT 0,
  otp_sent_at TEXT,
  resend_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS platform_payment_config (
  id TEXT PRIMARY KEY,
  account_holder_name TEXT NOT NULL DEFAULT '',
  bank_provider TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  supported_currency TEXT NOT NULL DEFAULT '',
  usd_pkr_rate REAL,
  wallet_provider TEXT NOT NULL DEFAULT '',
  wallet_account_name TEXT NOT NULL DEFAULT '',
  wallet_number TEXT NOT NULL DEFAULT '',
  updated_by TEXT,
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_billing_org ON billing_payments(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_manual_payment_org ON manual_payment_requests(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_manual_payment_ref ON manual_payment_requests(reference_id);
CREATE INDEX IF NOT EXISTS idx_products_org_created ON products(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_org_barcode ON products(organization_id, barcode);
CREATE INDEX IF NOT EXISTS idx_inventory_org_product ON inventory(organization_id, product_id);
CREATE INDEX IF NOT EXISTS idx_adjustments_org_created ON inventory_adjustments(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customers_org_created ON customers(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_suppliers_org_created ON suppliers(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_org_created ON sales(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_org_date ON sales(organization_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_purchases_org_created ON purchases(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_purchases_org_date ON purchases(organization_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_org_created ON expenses(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_org_date ON expenses(organization_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_payments_org_created ON payments(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_org_date ON payments(organization_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_warehouses_org_created ON warehouses(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_warehouse_stock_org_wh ON warehouse_stock(organization_id, warehouse_id, product_id);
CREATE INDEX IF NOT EXISTS idx_transfers_org_created ON stock_transfers(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_branches_org_created ON branches(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_org_created ON audit_events(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_events_org_created ON subscription_events(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orgs_created ON organizations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at DESC);
