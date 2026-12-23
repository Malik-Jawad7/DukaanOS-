-- Scalability composite indexes for tenant-scoped queries and pagination.
-- Safe and idempotent; does not modify existing rows, plans, or payment history.

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_billing_org_created ON billing_payments(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_manual_payment_org_created ON manual_payment_requests(organization_id, created_at DESC);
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
