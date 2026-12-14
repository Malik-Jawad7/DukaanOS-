-- Additive manual payment requests. Existing billing_payments rows are left as they are.
CREATE TABLE IF NOT EXISTS manual_payment_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  subscription_id TEXT,
  plan_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'otp_pending', 'completed')),
  reference_id TEXT NOT NULL,
  receipt_name TEXT,
  receipt_mime TEXT,
  receipt_data TEXT,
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

CREATE INDEX IF NOT EXISTS idx_manual_payment_org ON manual_payment_requests(organization_id);

ALTER TABLE manual_payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE manual_payment_requests FORCE ROW LEVEL SECURITY;
