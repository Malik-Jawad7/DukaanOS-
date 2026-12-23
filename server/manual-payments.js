import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { withTransaction } from './db.js';
import { sendMail } from './mail.js';
import { HttpError, adminEmails, nowIso, parseJson, secretHash } from './security.js';
import { readPlan } from './domain.js';

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const MAX_RESENDS = 5;
const ALLOWED_FLAGS = new Set([
  'amount_mismatch',
  'underpayment',
  'overpayment',
  'currency_mismatch',
  'wrong_recipient',
  'duplicate_reference',
  'incomplete_receipt',
  'suspicious_details',
]);
const BLOCKING_FLAGS = new Set([
  'underpayment',
  'currency_mismatch',
  'wrong_recipient',
  'duplicate_reference',
  'incomplete_receipt',
  'suspicious_details',
]);

let testOtp = '';

export function takeTestOtp() {
  if (process.env.NODE_ENV !== 'test') throw new Error('OTP capture is only available in tests.');
  const code = testOtp;
  testOtp = '';
  return code;
}

function clip(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function addMonths(iso, count) {
  const date = new Date(iso);
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString();
}

function assertNoSensitiveCardCodes(fields) {
  for (const raw of fields) {
    if (raw == null) continue;
    const value = String(raw);
    if (/\b(?:cvv|cvc|card\s*pin|one[-\s]?time\s*password)\b/i.test(value)) {
      throw new HttpError(400, 'Do not enter card security codes, PINs, or one-time passwords.', 'SENSITIVE_PAYMENT_DATA');
    }
  }
}

function parseSupportedCurrencies(value) {
  const raw = clip(value, 30).toUpperCase();
  if (!raw) return [];
  const items = raw.split(/[\s,/]+/).filter(Boolean);
  const out = [];
  if (items.includes('USD')) out.push('USD');
  if (items.includes('PKR')) out.push('PKR');
  return out;
}

function normalizeSupportedCurrencyLabel(value) {
  const list = parseSupportedCurrencies(value);
  if (list.length === 0) return '';
  return list.join(', ');
}

function normalizeComparison(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function dedupeFlags(list) {
  const seen = new Set();
  const out = [];
  for (const item of list || []) {
    const clean = clip(item, 40);
    if (ALLOWED_FLAGS.has(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

async function readPaymentConfig(db) {
  const row = await db.prepare('SELECT * FROM platform_payment_config WHERE id = ?').get('default');
  const accountHolderName = clip(row?.account_holder_name, 120);
  const bankProvider = clip(row?.bank_provider, 80);
  const accountNumber = clip(row?.account_number, 60);
  const supportedCurrency = normalizeSupportedCurrencyLabel(row?.supported_currency);
  const supportedCurrencies = parseSupportedCurrencies(supportedCurrency);
  const rawRate = row?.usd_pkr_rate == null ? null : Number(row.usd_pkr_rate);
  const usdPkrRate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : null;

  const walletProvider = clip(row?.wallet_provider, 80);
  const walletAccountName = clip(row?.wallet_account_name, 120);
  const walletNumber = clip(row?.wallet_number, 60);
  const walletConfigured = Boolean(walletProvider && walletAccountName && walletNumber);

  const missingFields = [];
  const missingLabels = [];
  if (!accountHolderName) {
    missingFields.push('accountHolderName');
    missingLabels.push('Account holder name');
  }
  if (!bankProvider) {
    missingFields.push('bankProvider');
    missingLabels.push('Bank / payment provider');
  }
  if (!accountNumber) {
    missingFields.push('accountNumber');
    missingLabels.push('Account number or IBAN');
  }
  if (!supportedCurrency) {
    missingFields.push('supportedCurrency');
    missingLabels.push('Supported currency');
  }

  const configured = missingFields.length === 0;
  const pkrConfigured = configured && supportedCurrencies.includes('PKR') && usdPkrRate !== null;
  const usdConfigured = configured && supportedCurrencies.includes('USD');

  if (supportedCurrencies.includes('PKR') && usdPkrRate === null) {
    missingLabels.push('USD-to-PKR exchange rate');
  }

  return {
    configured,
    missingFields,
    missingLabels,
    accountHolderName,
    bankProvider,
    accountNumber,
    supportedCurrency,
    supportedCurrencies,
    usdPkrRate,
    pkrConfigured,
    usdConfigured,
    walletProvider,
    walletAccountName,
    walletNumber,
    walletConfigured,
    updatedBy: row?.updated_by || '',
    updatedAt: row?.updated_at || '',
  };
}

function publicRequest(row, plan) {
  if (!row) return null;
  const systemFlags = parseJson(row.system_flags_json, []);
  const adminFlags = parseJson(row.admin_flags_json, []);
  return {
    id: row.id,
    planId: row.plan_id,
    planName: plan?.name || row.plan_id,
    amountUsd: row.amount_cents / 100,
    currency: row.currency,
    expectedAmount: row.expected_amount != null ? Number(row.expected_amount) : row.amount_cents / 100,
    expectedCurrency: row.expected_currency || row.currency || 'USD',
    reportedAmount: row.reported_amount != null ? Number(row.reported_amount) : null,
    reportedCurrency: row.reported_currency || row.currency || 'USD',
    exchangeRateUsed: row.exchange_rate_used != null ? Number(row.exchange_rate_used) : null,
    amountStatus: row.amount_status || 'exact',
    paymentMethod: row.payment_method || 'bank_transfer',
    senderName: row.sender_name || '',
    senderAccount: row.sender_account || '',
    recipientEntered: row.recipient_entered || '',
    paymentDate: row.payment_date || '',
    receiptConfirmedSuccess: Boolean(row.receipt_status_claimed),
    flags: dedupeFlags([...systemFlags, ...adminFlags]),
    status: row.status,
    referenceId: row.reference_id,
    hasReceipt: Boolean(row.receipt_data),
    createdAt: row.created_at,
    completedAt: row.completed_at || '',
  };
}

function instructions(plan, config) {
  const amountUsd = round2(plan.priceCents / 100);
  const amountPkr = config.usdPkrRate ? round2(amountUsd * config.usdPkrRate) : null;
  const paymentMethods = [
    {
      id: 'bank_transfer',
      label: 'Bank Transfer',
      available: config.configured,
      accountHolderName: config.accountHolderName,
      provider: config.bankProvider,
      accountNumber: config.accountNumber,
      supportedCurrency: config.supportedCurrency,
    },
  ];
  if (config.configured && config.walletConfigured) {
    paymentMethods.push({
      id: 'mobile_wallet',
      label: 'Mobile Wallet',
      available: true,
      accountHolderName: config.walletAccountName,
      provider: config.walletProvider,
      accountNumber: config.walletNumber,
      supportedCurrency: config.supportedCurrency,
    });
  }
  paymentMethods.push({
    id: 'online_gateway',
    label: 'Online Payment Gateway',
    available: false,
    comingSoon: true,
  });

  return {
    configured: config.configured,
    missingFields: config.missingFields,
    missingLabels: config.missingLabels,
    accountHolderName: config.accountHolderName,
    bankProvider: config.bankProvider,
    accountNumber: config.accountNumber,
    accountLabel: 'Account number / IBAN',
    supportedCurrency: config.supportedCurrency,
    supportedCurrencies: config.supportedCurrencies,
    usdPkrRate: config.usdPkrRate,
    pkrConfigured: config.pkrConfigured,
    usdConfigured: config.usdConfigured,
    walletConfigured: config.walletConfigured,
    walletProvider: config.walletProvider,
    walletAccountName: config.walletAccountName,
    walletNumber: config.walletNumber,
    paymentMethods,
    planId: plan.id,
    planName: plan.name,
    planDescription: plan.description || '',
    planHighlights: Array.isArray(plan.highlights) ? plan.highlights : [],
    billingPeriod: plan.interval || 'month',
    amountUsd,
    amountPkr,
    currency: 'USD',
    note: config.configured
      ? 'Transfer the exact amount shown for your selected currency, then submit the transaction reference and receipt. A receipt or transaction ID does not verify or activate your plan. Subscription activates only after platform admin bank-record verification and your 6-digit email OTP.'
      : 'Recipient payment account details are not configured yet. Real customer payments are disabled until a platform administrator configures recipient details.',
  };
}

async function membership(db, user, session) {
  const orgId = session?.active_organization_id;
  if (!orgId) throw new HttpError(409, 'Choose a plan to create your workspace.', 'NO_ORGANIZATION');
  const member = await db.prepare(
    'SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ?'
  ).get(orgId, user.id);
  if (!member) throw new HttpError(403, 'This workspace is not on your account.', 'FORBIDDEN');
  const org = await db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId);
  const subscription = await db.prepare('SELECT * FROM subscriptions WHERE organization_id = ?').get(orgId);
  return { org, member, subscription };
}

async function payablePlan(db, subscription) {
  if (!subscription) throw new HttpError(409, 'Choose a paid plan first.', 'NO_SUBSCRIPTION');
  const plan = await readPlan(db, subscription.plan_id);
  if (!plan || !plan.active || plan.id === 'trial' || !plan.priceCents) {
    throw new HttpError(400, 'Choose Starter, Growth, or Business before paying.', 'PLAN_NOT_FOUND');
  }
  return plan;
}

async function assertPlatformAdmin(db, user) {
  const should = adminEmails().includes(user.email) ? 1 : 0;
  if (Number(user.is_platform_admin) !== should) {
    await db.prepare('UPDATE users SET is_platform_admin = ?, updated_at = ? WHERE id = ?').run(should, nowIso(), user.id);
    user.is_platform_admin = should;
  }
  if (!user.is_platform_admin) throw new HttpError(403, 'Platform admin access is required.', 'FORBIDDEN');
}

function hasValidMagicBytes(bytes, mime) {
  if (mime === 'image/png') {
    return bytes.length >= 8
      && bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47
      && bytes[4] === 0x0d
      && bytes[5] === 0x0a
      && bytes[6] === 0x1a
      && bytes[7] === 0x0a;
  }
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return bytes.length >= 12
      && bytes.subarray(0, 4).toString('ascii') === 'RIFF'
      && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mime === 'application/pdf') {
    return bytes.length >= 5 && bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

function decodeReceipt(input) {
  if (!input || !input.data) {
    throw new HttpError(400, 'Upload the payment receipt showing sender, recipient, reference, amount, date/time, and successful status.', 'RECEIPT_REQUIRED');
  }
  const mime = clip(input.type, 80).toLowerCase();
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
  if (!allowed.includes(mime)) {
    throw new HttpError(400, 'Upload a PNG, JPEG, WEBP, or PDF receipt.', 'VALIDATION');
  }
  const raw = String(input.data);
  const base64 = (raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw).replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(base64)) {
    throw new HttpError(400, 'The receipt file could not be read.', 'VALIDATION');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 32 || bytes.length > 1_500_000) {
    throw new HttpError(400, 'The receipt must be between 32 bytes and 1.5 MB.', 'VALIDATION');
  }
  if (!hasValidMagicBytes(bytes, mime)) {
    throw new HttpError(400, 'The receipt file content does not match its declared file type.', 'VALIDATION');
  }
  return { name: clip(input.name, 120) || 'receipt', mime, data: base64 };
}

async function latestForOrg(db, orgId) {
  return db.prepare(
    'SELECT * FROM manual_payment_requests WHERE organization_id = ? ORDER BY created_at DESC LIMIT 1'
  ).get(orgId);
}

async function recordEvent(db, organizationId, subscriptionId, eventType, payload) {
  await db.prepare(
    `INSERT INTO subscription_events (id, organization_id, subscription_id, event_type, payload_json, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), organizationId, subscriptionId, eventType, JSON.stringify(payload || {}), null, nowIso());
}

function issueCode() {
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  if (process.env.NODE_ENV === 'test') testOtp = code;
  return code;
}

async function deliverCode(user, plan, code) {
  const result = await sendMail({
    to: user.email,
    subject: 'Your DukaanOS activation code',
    text: [
      `Your ${plan.name} payment was checked by the platform admin.`,
      `Enter this code to activate the plan: ${code}`,
      'The code expires in 10 minutes and works once.',
      'The code only confirms that you can read this email. It does not replace the payment check.',
    ].join('\n'),
  });
  return Boolean(result.delivered);
}

async function storeCode(db, requestId, code, status) {
  const expires = new Date(Date.now() + OTP_TTL_MS).toISOString();
  await db.prepare(
    `UPDATE manual_payment_requests
     SET status = ?, otp_hash = ?, otp_expires_at = ?, otp_attempts = 0, otp_sent_at = ?
     WHERE id = ?`
  ).run(status, secretHash(`${requestId}:${code}`), expires, nowIso(), requestId);
}

export async function getPaymentSettings(db, user) {
  await assertPlatformAdmin(db, user);
  return { settings: await readPaymentConfig(db) };
}

export async function updatePaymentSettings(db, user, input) {
  await assertPlatformAdmin(db, user);
  const accountHolderName = clip(input.accountHolderName, 120);
  const bankProvider = clip(input.bankProvider, 80);
  const accountNumber = clip(input.accountNumber, 60);
  const supportedCurrency = normalizeSupportedCurrencyLabel(input.supportedCurrency);
  const walletProvider = clip(input.walletProvider, 80);
  const walletAccountName = clip(input.walletAccountName, 120);
  const walletNumber = clip(input.walletNumber, 60);
  assertNoSensitiveCardCodes([accountHolderName, bankProvider, accountNumber, walletProvider, walletAccountName, walletNumber]);

  if (accountHolderName.length < 2) {
    throw new HttpError(400, 'Account holder name is required.', 'VALIDATION');
  }
  if (bankProvider.length < 2) {
    throw new HttpError(400, 'Bank or payment provider is required.', 'VALIDATION');
  }
  if (accountNumber.length < 4) {
    throw new HttpError(400, 'Account number or IBAN is required.', 'VALIDATION');
  }
  if (!supportedCurrency) {
    throw new HttpError(400, 'Select a supported currency (PKR, USD, or USD, PKR).', 'VALIDATION');
  }
  const hasAnyWallet = Boolean(walletProvider || walletAccountName || walletNumber);
  if (hasAnyWallet && (!walletProvider || !walletAccountName || walletNumber.length < 4)) {
    throw new HttpError(400, 'Provide mobile wallet provider, account title, and wallet number, or leave all wallet fields blank.', 'VALIDATION');
  }

  let usdPkrRate = null;
  if (input.usdPkrRate !== '' && input.usdPkrRate != null) {
    const parsed = Number(input.usdPkrRate);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100000) {
      throw new HttpError(400, 'Enter a valid USD to PKR exchange rate greater than zero.', 'VALIDATION');
    }
    usdPkrRate = round2(parsed);
  }

  const ts = nowIso();
  const existing = await db.prepare('SELECT id FROM platform_payment_config WHERE id = ?').get('default');
  if (existing) {
    await db.prepare(
      `UPDATE platform_payment_config
       SET account_holder_name = ?, bank_provider = ?, account_number = ?, supported_currency = ?,
           usd_pkr_rate = ?, wallet_provider = ?, wallet_account_name = ?, wallet_number = ?,
           updated_by = ?, updated_at = ?
       WHERE id = 'default'`
    ).run(
      accountHolderName,
      bankProvider,
      accountNumber,
      supportedCurrency,
      usdPkrRate,
      walletProvider,
      walletAccountName,
      walletNumber,
      user.email,
      ts
    );
  } else {
    await db.prepare(
      `INSERT INTO platform_payment_config (
        id, account_holder_name, bank_provider, account_number, supported_currency, usd_pkr_rate,
        wallet_provider, wallet_account_name, wallet_number, updated_by, updated_at
      ) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      accountHolderName,
      bankProvider,
      accountNumber,
      supportedCurrency,
      usdPkrRate,
      walletProvider,
      walletAccountName,
      walletNumber,
      user.email,
      ts
    );
  }
  await recordEvent(db, null, null, 'payment_settings_updated', {
    by: user.email,
    supportedCurrency,
    hasUsdPkrRate: usdPkrRate !== null,
    walletConfigured: hasAnyWallet,
  });
  return { settings: await readPaymentConfig(db) };
}

export async function notifyPaymentAvailability(db, user, session) {
  const { org, subscription } = await membership(db, user, session);
  await recordEvent(db, org.id, subscription?.id || null, 'payment_notify_requested', {
    email: user.email,
    planId: subscription?.plan_id || null,
  });
  return {
    ok: true,
    email: user.email,
    message: `Saved. We will notify ${user.email} when payment configuration is active.`,
  };
}

export async function manualPaymentView(db, user, session) {
  const { subscription } = await membership(db, user, session);
  const config = await readPaymentConfig(db);
  const row = await latestForOrg(db, session.active_organization_id);
  const open = row && ['pending', 'approved', 'otp_pending'].includes(row.status);
  const planId = open ? row.plan_id : subscription?.plan_id;
  const plan = planId ? await readPlan(db, planId) : null;
  const payable = plan && plan.id !== 'trial' && (open ? row.amount_cents : plan.priceCents)
    ? instructions({ ...plan, priceCents: open ? row.amount_cents : plan.priceCents }, config)
    : null;
  return {
    instructions: payable,
    request: publicRequest(row, plan),
  };
}

export async function submitManualPayment(db, user, session, input) {
  const referenceId = clip(input.referenceId, 80);
  const paymentMethod = clip(input.paymentMethod || 'bank_transfer', 30).toLowerCase();
  const paymentCurrency = clip(input.paymentCurrency || 'USD', 10).toUpperCase();
  const reportedAmount = Number(input.reportedAmount);
  const senderName = clip(input.senderName, 120);
  const senderAccount = clip(input.senderAccount, 80);
  const recipientEntered = clip(input.recipientEntered, 120);
  const paymentDate = clip(input.paymentDate, 60);
  const receiptConfirmedSuccess = Boolean(input.receiptConfirmedSuccess);

  assertNoSensitiveCardCodes([referenceId, senderName, senderAccount, recipientEntered, paymentDate]);

  if (!['bank_transfer', 'mobile_wallet'].includes(paymentMethod)) {
    throw new HttpError(400, 'Choose an available payment method.', 'VALIDATION');
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{3,79}$/.test(referenceId)) {
    throw new HttpError(400, 'Enter a valid transaction or reference ID (4-80 characters).', 'VALIDATION');
  }
  if (!['USD', 'PKR'].includes(paymentCurrency)) {
    throw new HttpError(400, 'Choose USD or PKR for the payment currency.', 'VALIDATION');
  }
  if (!Number.isFinite(reportedAmount) || reportedAmount <= 0 || reportedAmount > 100_000_000) {
    throw new HttpError(400, 'Enter the exact payment amount you transferred.', 'VALIDATION');
  }
  if (senderName.length < 2) {
    throw new HttpError(400, 'Enter the sender name shown on the receipt.', 'VALIDATION');
  }

  const receipt = decodeReceipt(input.receipt);

  return withTransaction(db, async () => {
    const { org, member, subscription } = await membership(db, user, session);
    if (!['owner', 'admin'].includes(member.role)) {
      throw new HttpError(403, 'Only an owner or admin can submit a subscription payment.', 'FORBIDDEN');
    }
    const config = await readPaymentConfig(db);
    if (!config.configured) {
      throw new HttpError(
        503,
        'Manual payment recipient details are not configured yet. Real payments are disabled until configured by an administrator.',
        'PAYMENT_CONFIG_INCOMPLETE'
      );
    }
    if (paymentMethod === 'mobile_wallet' && !config.walletConfigured) {
      throw new HttpError(400, 'Mobile wallet payments are not configured.', 'PAYMENT_METHOD_UNAVAILABLE');
    }
    if (paymentCurrency === 'PKR' && !config.pkrConfigured) {
      throw new HttpError(
        400,
        'A transparent USD to PKR exchange rate must be configured by the platform administrator before accepting PKR payments.',
        'EXCHANGE_RATE_NOT_CONFIGURED'
      );
    }

    const plan = await payablePlan(db, subscription);
    const open = await db.prepare(
      `SELECT id FROM manual_payment_requests WHERE organization_id = ? AND status IN ('pending', 'approved', 'otp_pending')`
    ).get(org.id);
    if (open) throw new HttpError(409, 'A payment request is already open for this workspace.', 'PAYMENT_OPEN');

    const normalizedRef = referenceId.trim().toUpperCase();
    const sameRefs = await db.prepare(
      `SELECT id, organization_id, status FROM manual_payment_requests WHERE UPPER(TRIM(reference_id)) = ?`
    ).all(normalizedRef);

    const activeOrCrossOrgDuplicate = sameRefs.find((item) => (
      ['pending', 'approved', 'otp_pending', 'completed'].includes(item.status)
      || item.organization_id !== org.id
    ));
    if (activeOrCrossOrgDuplicate) {
      await recordEvent(db, org.id, subscription.id, 'duplicate_reference_blocked', {
        referenceId,
        matchedRequestId: activeOrCrossOrgDuplicate.id,
      });
      throw new HttpError(409, 'This transaction reference has already been used. Duplicate transaction IDs are not allowed.', 'DUPLICATE_REFERENCE');
    }

    const planUsd = round2(plan.priceCents / 100);
    const exchangeRateUsed = paymentCurrency === 'PKR' ? config.usdPkrRate : (config.usdPkrRate || null);
    const expectedCurrency = paymentCurrency;
    const expectedAmount = paymentCurrency === 'PKR' ? round2(planUsd * config.usdPkrRate) : planUsd;
    const normalizedReportedAmount = round2(reportedAmount);

    const systemFlags = [];
    if (!config.supportedCurrencies.includes(paymentCurrency)) {
      systemFlags.push('currency_mismatch');
    }
    let amountStatus = 'exact';
    if (normalizedReportedAmount < expectedAmount - 0.01) {
      amountStatus = 'underpayment';
      systemFlags.push('underpayment', 'amount_mismatch');
    } else if (normalizedReportedAmount > expectedAmount + 0.01) {
      amountStatus = 'overpayment';
      systemFlags.push('overpayment', 'amount_mismatch');
    } else if (systemFlags.includes('currency_mismatch')) {
      amountStatus = 'currency_mismatch';
    }

    if (recipientEntered) {
      const targetNumber = paymentMethod === 'mobile_wallet' ? config.walletNumber : config.accountNumber;
      const targetBank = paymentMethod === 'mobile_wallet' ? config.walletProvider : config.bankProvider;
      const targetHolder = paymentMethod === 'mobile_wallet' ? config.walletAccountName : config.accountHolderName;
      const enteredNorm = normalizeComparison(recipientEntered);
      const acctNorm = normalizeComparison(targetNumber);
      const bankNorm = normalizeComparison(targetBank);
      const holderNorm = normalizeComparison(targetHolder);
      const matchesAccount = enteredNorm && acctNorm && (enteredNorm === acctNorm || enteredNorm.includes(acctNorm) || acctNorm.includes(enteredNorm));
      const matchesHolderOrBank = enteredNorm && ((holderNorm && enteredNorm.includes(holderNorm)) || (bankNorm && enteredNorm.includes(bankNorm)));
      if (!matchesAccount && !matchesHolderOrBank) {
        systemFlags.push('wrong_recipient');
      }
    }

    if (!senderName || !senderAccount || !paymentDate || !receiptConfirmedSuccess) {
      systemFlags.push('incomplete_receipt');
    }

    if (sameRefs.length > 0) {
      systemFlags.push('duplicate_reference');
    }

    if (/^(.)\1+$/.test(referenceId) || /^(?:test|demo|fake|sample|123456)$/i.test(referenceId)) {
      systemFlags.push('suspicious_details');
    }

    const finalFlags = dedupeFlags(systemFlags);
    const id = randomUUID();
    await db.prepare(
      `INSERT INTO manual_payment_requests (
        id, organization_id, user_id, subscription_id, plan_id, amount_cents, currency,
        expected_amount, expected_currency, reported_amount, reported_currency, exchange_rate_used, amount_status,
        payment_method, status, reference_id, sender_name, sender_account, recipient_entered, payment_date, receipt_status_claimed,
        receipt_name, receipt_mime, receipt_data, system_flags_json, admin_flags_json, otp_attempts, resend_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, 0, ?)`
    ).run(
      id,
      org.id,
      user.id,
      subscription.id,
      plan.id,
      plan.priceCents,
      paymentCurrency,
      expectedAmount,
      expectedCurrency,
      normalizedReportedAmount,
      paymentCurrency,
      exchangeRateUsed,
      amountStatus,
      paymentMethod,
      referenceId,
      senderName,
      senderAccount,
      recipientEntered,
      paymentDate,
      receiptConfirmedSuccess ? 1 : 0,
      receipt.name,
      receipt.mime,
      receipt.data,
      JSON.stringify(finalFlags),
      nowIso()
    );
    await recordEvent(db, org.id, subscription.id, 'manual_payment_submitted', {
      requestId: id,
      planId: plan.id,
      reportedCurrency: paymentCurrency,
      reportedAmount: normalizedReportedAmount,
      expectedAmount,
      amountStatus,
      flags: finalFlags,
    });
    const row = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ? AND organization_id = ?').get(id, org.id);
    return { request: publicRequest(row, plan), instructions: instructions(plan, config) };
  });
}

export async function listManualPayments(db, user) {
  await assertPlatformAdmin(db, user);
  const rows = await db.prepare(
    `SELECT r.id, r.organization_id, r.plan_id, r.amount_cents, r.currency,
            r.expected_amount, r.expected_currency, r.reported_amount, r.reported_currency,
            r.exchange_rate_used, r.amount_status, r.payment_method, r.status, r.reference_id,
            r.sender_name, r.sender_account, r.recipient_entered, r.payment_date, r.receipt_status_claimed,
            r.receipt_name, r.receipt_mime, r.system_flags_json, r.admin_flags_json, r.admin_notes,
            r.verification_checks_json, r.rejection_reason, r.created_at, r.reviewed_at, r.completed_at,
            o.name AS organization_name, u.email AS user_email
     FROM manual_payment_requests r
     JOIN organizations o ON o.id = r.organization_id
     JOIN users u ON u.id = r.user_id
     ORDER BY r.created_at DESC
     LIMIT 200`
  ).all();
  return {
    requests: rows.map((row) => {
      const systemFlags = parseJson(row.system_flags_json, []);
      const adminFlags = parseJson(row.admin_flags_json, []);
      return {
        id: row.id,
        organizationId: row.organization_id,
        organizationName: row.organization_name,
        userEmail: row.user_email,
        planId: row.plan_id,
        amountUsd: row.amount_cents / 100,
        currency: row.currency,
        expectedAmount: row.expected_amount != null ? Number(row.expected_amount) : row.amount_cents / 100,
        expectedCurrency: row.expected_currency || row.currency || 'USD',
        reportedAmount: row.reported_amount != null ? Number(row.reported_amount) : row.amount_cents / 100,
        reportedCurrency: row.reported_currency || row.currency || 'USD',
        exchangeRateUsed: row.exchange_rate_used != null ? Number(row.exchange_rate_used) : null,
        amountStatus: row.amount_status || 'exact',
        paymentMethod: row.payment_method || 'bank_transfer',
        status: row.status,
        referenceId: row.reference_id,
        senderName: row.sender_name || '',
        senderAccount: row.sender_account || '',
        recipientEntered: row.recipient_entered || '',
        paymentDate: row.payment_date || '',
        receiptConfirmedSuccess: Boolean(row.receipt_status_claimed),
        hasReceipt: Boolean(row.receipt_name),
        receiptMime: row.receipt_mime || '',
        systemFlags: dedupeFlags(systemFlags),
        adminFlags: dedupeFlags(adminFlags),
        flags: dedupeFlags([...systemFlags, ...adminFlags]),
        adminNotes: row.admin_notes || '',
        verificationChecks: parseJson(row.verification_checks_json, null),
        rejectionReason: row.rejection_reason || '',
        createdAt: row.created_at,
        reviewedAt: row.reviewed_at || '',
        completedAt: row.completed_at || '',
      };
    }),
  };
}

async function receiptFor(db, requestId, orgId) {
  const row = orgId
    ? await db.prepare('SELECT receipt_name, receipt_mime, receipt_data FROM manual_payment_requests WHERE id = ? AND organization_id = ?').get(requestId, orgId)
    : await db.prepare('SELECT receipt_name, receipt_mime, receipt_data FROM manual_payment_requests WHERE id = ?').get(requestId);
  if (!row || !row.receipt_data) throw new HttpError(404, 'Receipt not found.', 'NOT_FOUND');
  return { name: row.receipt_name, type: row.receipt_mime, data: row.receipt_data };
}

export async function ownReceipt(db, user, session, requestId) {
  const { org } = await membership(db, user, session);
  return receiptFor(db, requestId, org.id);
}

export async function adminReceipt(db, user, requestId) {
  await assertPlatformAdmin(db, user);
  return receiptFor(db, requestId, '');
}

export async function flagManualPayment(db, admin, requestId, input = {}) {
  await assertPlatformAdmin(db, admin);
  const flags = dedupeFlags(Array.isArray(input.flags) ? input.flags : []);
  const notes = clip(input.notes, 500);
  return withTransaction(db, async () => {
    const current = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(requestId);
    if (!current) throw new HttpError(404, 'Payment request not found.', 'NOT_FOUND');
    if (current.status !== 'pending') {
      throw new HttpError(409, 'Only pending payment requests can be flagged.', 'PAYMENT_REVIEWED');
    }
    await db.prepare(
      `UPDATE manual_payment_requests SET admin_flags_json = ?, admin_notes = ? WHERE id = ? AND status = 'pending'`
    ).run(JSON.stringify(flags), notes, requestId);
    await recordEvent(db, current.organization_id, current.subscription_id, 'manual_payment_flagged', {
      requestId,
      flags,
    });
    const row = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(requestId);
    const plan = await readPlan(db, row.plan_id);
    return { request: publicRequest(row, plan), adminFlags: flags, adminNotes: notes };
  });
}

export async function approveManualPayment(db, admin, requestId, input = {}) {
  await assertPlatformAdmin(db, admin);
  const checks = input?.checks && typeof input.checks === 'object' ? input.checks : null;
  const requiredChecks = [
    'bankRecordVerified',
    'amountVerified',
    'recipientVerified',
    'referenceVerified',
    'receiptVerified',
  ];
  if (!checks || requiredChecks.some((key) => checks[key] !== true)) {
    throw new HttpError(
      400,
      'Verify actual bank/provider records, amount, recipient, reference, and receipt before approving.',
      'VERIFICATION_CHECKS_REQUIRED'
    );
  }

  return withTransaction(db, async () => {
    const current = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(requestId);
    if (!current) throw new HttpError(404, 'Payment request not found.', 'NOT_FOUND');
    if (current.status !== 'pending') {
      throw new HttpError(409, 'This payment request was already reviewed.', 'PAYMENT_REVIEWED');
    }

    const systemFlags = parseJson(current.system_flags_json, []);
    const adminFlags = parseJson(current.admin_flags_json, []);
    const activeFlags = dedupeFlags([...systemFlags, ...adminFlags]);
    const blocking = activeFlags.filter((flag) => BLOCKING_FLAGS.has(flag) || adminFlags.includes('amount_mismatch'));
    if (blocking.length > 0) {
      throw new HttpError(
        409,
        `Cannot approve a flagged payment (${blocking.join(', ')}). Reject it instead.`,
        'PAYMENT_FLAGGED'
      );
    }

    const sanitizedChecks = {
      bankRecordVerified: true,
      amountVerified: true,
      recipientVerified: true,
      referenceVerified: true,
      receiptVerified: true,
      verifiedBy: admin.email,
      verifiedAt: nowIso(),
    };
    const marked = await db.prepare(
      `UPDATE manual_payment_requests
       SET reviewed_by = ?, reviewed_at = ?, verification_checks_json = ?, admin_notes = COALESCE(?, admin_notes)
       WHERE id = ? AND status = 'pending'`
    ).run(admin.id, nowIso(), JSON.stringify(sanitizedChecks), input.notes ? clip(input.notes, 500) : null, requestId);
    if (!marked.changes) throw new HttpError(409, 'This payment request was already reviewed.', 'PAYMENT_REVIEWED');
    const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(current.user_id);
    const plan = await readPlan(db, current.plan_id);
    if (!plan) throw new HttpError(404, 'Plan not found.', 'PLAN_NOT_FOUND');
    const code = issueCode();
    const delivered = await deliverCode(user, plan, code);
    await storeCode(db, requestId, code, delivered ? 'otp_pending' : 'approved');
    await recordEvent(db, current.organization_id, current.subscription_id, 'manual_payment_approved', {
      requestId,
      emailDelivered: delivered,
      checks: sanitizedChecks,
    });
    const row = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(requestId);
    return { request: publicRequest(row, plan), emailDelivered: delivered };
  });
}

export async function rejectManualPayment(db, admin, requestId, inputOrReason) {
  await assertPlatformAdmin(db, admin);
  const input = typeof inputOrReason === 'object' && inputOrReason !== null ? inputOrReason : { reason: inputOrReason };
  const reason = clip(input.reason, 500);
  if (reason.length < 3) throw new HttpError(400, 'Enter an internal rejection reason.', 'VALIDATION');
  const flags = Array.isArray(input.flags) ? dedupeFlags(input.flags) : null;
  const notes = input.notes != null ? clip(input.notes, 500) : null;

  return withTransaction(db, async () => {
    const updated = await db.prepare(
      `UPDATE manual_payment_requests
       SET status = 'rejected', rejection_reason = ?,
           admin_flags_json = COALESCE(?, admin_flags_json),
           admin_notes = COALESCE(?, admin_notes),
           reviewed_by = ?, reviewed_at = ?, otp_hash = NULL
       WHERE id = ? AND status = 'pending'`
    ).run(reason, flags ? JSON.stringify(flags) : null, notes, admin.id, nowIso(), requestId);
    if (!updated.changes) throw new HttpError(409, 'Only a pending request can be rejected.', 'PAYMENT_REVIEWED');
    const row = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(requestId);
    await recordEvent(db, row.organization_id, row.subscription_id, 'manual_payment_rejected', {
      requestId,
      flags: parseJson(row.admin_flags_json, []),
    });
    const plan = await readPlan(db, row.plan_id);
    return { request: publicRequest(row, plan) };
  });
}

export async function resendManualOtp(db, user, session) {
  const { org } = await membership(db, user, session);
  const row = await db.prepare(
    `SELECT * FROM manual_payment_requests
     WHERE organization_id = ? AND status IN ('approved', 'otp_pending')
     ORDER BY created_at DESC LIMIT 1`
  ).get(org.id);
  if (!row) throw new HttpError(404, 'No payment is waiting for an activation code.', 'NOT_FOUND');
  if (Number(row.resend_count) >= MAX_RESENDS) {
    throw new HttpError(429, 'This payment has used its code resends. Contact support.', 'OTP_RESEND_LIMIT');
  }
  if (row.otp_sent_at && Date.now() - new Date(row.otp_sent_at).getTime() < RESEND_COOLDOWN_MS) {
    throw new HttpError(429, 'Wait a minute before requesting another code.', 'OTP_COOLDOWN');
  }
  const plan = await readPlan(db, row.plan_id);
  const code = issueCode();
  const delivered = await deliverCode(user, plan, code);
  await db.prepare(
    `UPDATE manual_payment_requests SET resend_count = resend_count + 1 WHERE id = ? AND organization_id = ?`
  ).run(row.id, org.id);
  await storeCode(db, row.id, code, delivered ? 'otp_pending' : 'approved');
  const next = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(row.id);
  return { request: publicRequest(next, plan), emailDelivered: delivered };
}

export async function verifyManualOtp(db, user, session, codeInput) {
  const code = clip(codeInput, 6);
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Enter the 6-digit code from your email.', 'VALIDATION');
  const { org, subscription } = await membership(db, user, session);
  const row = await db.prepare(
    `SELECT * FROM manual_payment_requests
     WHERE organization_id = ? AND status IN ('approved', 'otp_pending')
     ORDER BY created_at DESC LIMIT 1`
  ).get(org.id);
  if (!row || !row.otp_hash) throw new HttpError(400, 'Request a new activation code.', 'OTP_REQUIRED');
  if (Number(row.otp_attempts) >= MAX_OTP_ATTEMPTS) {
    throw new HttpError(429, 'Too many incorrect codes. Request a new one.', 'OTP_LOCKED');
  }
  if (!row.otp_expires_at || new Date(row.otp_expires_at).getTime() <= Date.now()) {
    throw new HttpError(400, 'That code has expired. Request a new one.', 'OTP_EXPIRED');
  }
  const expected = Buffer.from(row.otp_hash);
  const actual = Buffer.from(secretHash(`${row.id}:${code}`));
  const matches = expected.length === actual.length && timingSafeEqual(expected, actual);
  if (!matches) {
    await db.prepare(
      'UPDATE manual_payment_requests SET otp_attempts = otp_attempts + 1 WHERE id = ? AND organization_id = ?'
    ).run(row.id, org.id);
    throw new HttpError(400, 'That code is not correct.', 'OTP_INVALID');
  }
  return withTransaction(db, async () => {
    const locked = await db.prepare(
      `UPDATE manual_payment_requests
       SET status = 'completed', completed_at = ?, otp_hash = NULL, otp_expires_at = NULL
       WHERE id = ? AND organization_id = ? AND status IN ('approved', 'otp_pending')`
    ).run(nowIso(), row.id, org.id);
    if (!locked.changes) throw new HttpError(409, 'This payment was already completed.', 'PAYMENT_COMPLETED');
    const plan = await readPlan(db, row.plan_id);
    if (!plan) throw new HttpError(404, 'Plan not found.', 'PLAN_NOT_FOUND');
    const ts = nowIso();
    const expires = addMonths(ts, 1);
    if (!subscription) throw new HttpError(409, 'Choose a plan first.', 'NO_SUBSCRIPTION');
    await db.prepare(
      `UPDATE billing_payments SET status = 'failed' WHERE organization_id = ? AND status = 'pending'`
    ).run(org.id);
    await db.prepare(
      `UPDATE subscriptions SET
        plan_id = ?, status = 'active', billing_start = COALESCE(billing_start, ?), next_billing_date = ?, expires_at = ?,
        payment_status = 'paid', renewal_status = 'manual', provider = 'manual', provider_subscription_ref = ?, updated_at = ?
       WHERE id = ? AND organization_id = ?`
    ).run(plan.id, ts, expires, expires, row.id, ts, subscription.id, org.id);
    await db.prepare(
      `INSERT INTO billing_payments (
        id, organization_id, subscription_id, plan_id, amount_cents, currency, status, mode, provider, provider_reference, created_at, confirmed_at
      ) VALUES (?, ?, ?, ?, ?, 'USD', 'succeeded', 'manual', 'manual', ?, ?, ?)`
    ).run(randomUUID(), org.id, subscription.id, plan.id, row.amount_cents, row.reference_id, row.created_at, ts);
    await recordEvent(db, org.id, subscription.id, 'manual_payment_completed', { requestId: row.id, planId: plan.id });
    return { status: 'completed', planId: plan.id };
  });
}
