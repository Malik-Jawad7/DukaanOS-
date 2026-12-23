-- Additive support for configurable payment methods (bank transfer & optional mobile wallet).
ALTER TABLE manual_payment_requests ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'bank_transfer';
ALTER TABLE platform_payment_config ADD COLUMN IF NOT EXISTS wallet_provider TEXT NOT NULL DEFAULT '';
ALTER TABLE platform_payment_config ADD COLUMN IF NOT EXISTS wallet_account_name TEXT NOT NULL DEFAULT '';
ALTER TABLE platform_payment_config ADD COLUMN IF NOT EXISTS wallet_number TEXT NOT NULL DEFAULT '';
