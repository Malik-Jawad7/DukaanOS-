-- PostgreSQL / Supabase schema for DukaanOS.
-- The local app enforces the same tenant rules in server/domain.js (SQLite).
-- Apply this file before any direct database client is given access.
-- Keep the secret server key out of frontend code and out of Vite env vars.
-- Identity is app.user_id (set by the API) or request.jwt.claim.sub (Supabase JWT).

CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    NULLIF(current_setting('app.user_id', true), ''),
    NULLIF(current_setting('request.jwt.claim.sub', true), '')
  );
$$;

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

CREATE OR REPLACE FUNCTION app_is_platform_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM users WHERE id = app_current_user_id() AND is_platform_admin = 1
  );
$$;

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
  tax_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
  tax_id TEXT,
  email TEXT,
  location TEXT,
  cash_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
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

CREATE OR REPLACE FUNCTION app_visible_org(org_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_is_platform_admin() OR EXISTS (
    SELECT 1 FROM organization_members
    WHERE organization_id = org_id AND user_id = app_current_user_id()
  );
$$;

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
  purchase_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  selling_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, sku)
);

CREATE TABLE IF NOT EXISTS inventory_adjustments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  delta DOUBLE PRECISION NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  product_id TEXT NOT NULL UNIQUE REFERENCES products(id),
  stock DOUBLE PRECISION NOT NULL DEFAULT 0,
  min_stock DOUBLE PRECISION NOT NULL DEFAULT 0,
  sold_units DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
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
  total_purchases DOUBLE PRECISION NOT NULL DEFAULT 0,
  outstanding_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  credit_limit DOUBLE PRECISION NOT NULL DEFAULT 0,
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
  total_supplied DOUBLE PRECISION NOT NULL DEFAULT 0,
  outstanding_payable DOUBLE PRECISION NOT NULL DEFAULT 0,
  lead_time_days INTEGER NOT NULL DEFAULT 0,
  payment_terms TEXT,
  last_purchase_date TEXT,
  rating DOUBLE PRECISION,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  date TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT,
  items_json TEXT NOT NULL,
  discount DOUBLE PRECISION NOT NULL DEFAULT 0,
  tax_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
  payment_method TEXT,
  status TEXT NOT NULL,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  tax_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  date TEXT NOT NULL,
  supplier_id TEXT,
  supplier_name TEXT,
  items_json TEXT NOT NULL,
  total_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL,
  notes TEXT,
  stock_received INTEGER NOT NULL DEFAULT 1,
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
  amount DOUBLE PRECISION NOT NULL,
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
  transaction_amount DOUBLE PRECISION NOT NULL,
  amount_received DOUBLE PRECISION NOT NULL DEFAULT 0,
  amount_paid DOUBLE PRECISION NOT NULL DEFAULT 0,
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

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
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

CREATE INDEX IF NOT EXISTS idx_members_user ON organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_members_org ON organization_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_products_org ON products(organization_id);
CREATE INDEX IF NOT EXISTS idx_customers_org ON customers(organization_id);
CREATE INDEX IF NOT EXISTS idx_sales_org ON sales(organization_id);
CREATE INDEX IF NOT EXISTS idx_payments_org ON payments(organization_id);
CREATE INDEX IF NOT EXISTS idx_billing_org ON billing_payments(organization_id);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE email_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_members FORCE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_events FORCE ROW LEVEL SECURITY;
ALTER TABLE trial_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE trial_claims FORCE ROW LEVEL SECURITY;
ALTER TABLE billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_payments FORCE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory FORCE ROW LEVEL SECURITY;
ALTER TABLE inventory_adjustments FORCE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers FORCE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales FORCE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases FORCE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses FORCE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;
ALTER TABLE payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_receipts FORCE ROW LEVEL SECURITY;
ALTER TABLE business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE document_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_returns FORCE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;

CREATE POLICY users_self ON users FOR SELECT USING (id = app_current_user_id() OR app_is_platform_admin());
CREATE POLICY profiles_self ON profiles FOR ALL USING (user_id = app_current_user_id() OR app_is_platform_admin()) WITH CHECK (user_id = app_current_user_id() OR app_is_platform_admin());
CREATE POLICY organizations_tenant ON organizations FOR ALL USING (app_visible_org(id)) WITH CHECK (app_visible_org(id));
CREATE POLICY organization_members_tenant ON organization_members FOR ALL USING (user_id = app_current_user_id() OR app_is_platform_admin()) WITH CHECK (user_id = app_current_user_id() OR app_is_platform_admin());
CREATE POLICY subscriptions_tenant ON subscriptions FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY subscription_plans_read ON subscription_plans FOR SELECT USING (true);
CREATE POLICY subscription_plans_admin ON subscription_plans FOR UPDATE USING (app_is_platform_admin()) WITH CHECK (app_is_platform_admin());
CREATE POLICY subscription_events_tenant ON subscription_events FOR SELECT USING (app_visible_org(organization_id) OR app_is_platform_admin());
CREATE POLICY billing_payments_tenant ON billing_payments FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY products_tenant ON products FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY inventory_tenant ON inventory FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY inventory_adjustments_tenant ON inventory_adjustments FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY customers_tenant ON customers FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY suppliers_tenant ON suppliers FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY sales_tenant ON sales FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY purchases_tenant ON purchases FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY expenses_tenant ON expenses FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY payments_tenant ON payments FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY payment_receipts_tenant ON payment_receipts FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY business_settings_tenant ON business_settings FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY document_returns_tenant ON document_returns FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY idempotency_keys_tenant ON idempotency_keys FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));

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
ALTER TABLE warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouses FORCE ROW LEVEL SECURITY;
ALTER TABLE warehouse_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouse_stock FORCE ROW LEVEL SECURITY;
ALTER TABLE stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transfers FORCE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY warehouses_tenant ON warehouses FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY warehouse_stock_tenant ON warehouse_stock FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY stock_transfers_tenant ON stock_transfers FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY branches_tenant ON branches FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));
CREATE POLICY audit_events_tenant ON audit_events FOR ALL USING (app_visible_org(organization_id)) WITH CHECK (app_visible_org(organization_id));

-- Sessions, email tokens, trial claims, and contact messages have no client policies.
-- With row level security forced, direct client roles cannot read or write them.
