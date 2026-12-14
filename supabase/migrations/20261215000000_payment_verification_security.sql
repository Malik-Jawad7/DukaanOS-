-- Additive payment verification security fields and platform recipient/FX settings.
-- Existing rows in manual_payment_requests and billing_payments are preserved.

ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS expected_amount DOUBLE PRECISION;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS expected_currency TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS reported_amount DOUBLE PRECISION;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS reported_currency TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS exchange_rate_used DOUBLE PRECISION;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS amount_status TEXT NOT NULL DEFAULT 'exact';
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS sender_name TEXT;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS sender_account TEXT;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS recipient_entered TEXT;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS payment_date TEXT;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS receipt_status_claimed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS system_flags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS admin_flags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS admin_notes TEXT;
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS verification_checks_json TEXT;

CREATE INDEX IF NOT EXISTS idx_manual_payment_ref ON manual_payment_requests(reference_id);

CREATE TABLE IF NOT EXISTS platform_payment_config (
  id TEXT PRIMARY KEY,
  account_holder_name TEXT NOT NULL DEFAULT '',
  bank_provider TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  supported_currency TEXT NOT NULL DEFAULT '',
  usd_pkr_rate DOUBLE PRECISION,
  updated_by TEXT,
  updated_at TEXT
);

ALTER TABLE platform_payment_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_payment_config FORCE ROW LEVEL SECURITY;
