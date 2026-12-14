import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { withTransaction } from './db.js';
import { sendMail } from './mail.js';
import { HttpError, adminEmails, nowIso, secretHash } from './security.js';
import { readPlan } from './domain.js';

// Shown on the checkout screen. This is the transfer account, not a secret.
export const MANUAL_PAYMENT_ACCOUNT = '03311367234';
const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const MAX_RESENDS = 5;

let testOtp = '';

export function takeTestOtp() {
  if (process.env.NODE_ENV !== 'test') throw new Error('OTP capture is only available in tests.');
  const code = testOtp;
  testOtp = '';
  return code;
}

function clip(value, max) {
  return String(value || '').trim().slice(0, max);
}

function addMonths(iso, count) {
  const date = new Date(iso);
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString();
}

function publicRequest(row, plan) {
  if (!row) return null;
  return {
    id: row.id,
    planId: row.plan_id,
    planName: plan?.name || row.plan_id,
    amountUsd: row.amount_cents / 100,
    currency: row.currency,
    status: row.status,
    referenceId: row.reference_id,
    hasReceipt: Boolean(row.receipt_data),
    createdAt: row.created_at,
    completedAt: row.completed_at || '',
  };
}

function instructions(plan) {
  return {
    accountNumber: MANUAL_PAYMENT_ACCOUNT,
    accountLabel: 'Account number',
    planId: plan.id,
    planName: plan.name,
    amountUsd: plan.priceCents / 100,
    currency: 'USD',
    note: 'Send the exact amount, then submit the transaction reference. A receipt does not mark the payment as received. The plan stays inactive until a platform admin verifies the transfer and you confirm the email code.',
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

function decodeReceipt(input) {
  if (!input || !input.data) return null;
  const mime = clip(input.type, 80);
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

export async function manualPaymentView(db, user, session) {
  const { subscription } = await membership(db, user, session);
  const row = await latestForOrg(db, session.active_organization_id);
  const open = row && ['pending', 'approved', 'otp_pending'].includes(row.status);
  const planId = open ? row.plan_id : subscription?.plan_id;
  const plan = planId ? await readPlan(db, planId) : null;
  const payable = plan && plan.id !== 'trial' && (open ? row.amount_cents : plan.priceCents)
    ? { ...instructions(plan), amountUsd: (open ? row.amount_cents : plan.priceCents) / 100 }
    : null;
  return {
    instructions: payable,
    request: publicRequest(row, plan),
  };
}

export async function submitManualPayment(db, user, session, input) {
  const referenceId = clip(input.referenceId, 80);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{3,79}$/.test(referenceId)) {
    throw new HttpError(400, 'Enter the transaction or reference ID from your transfer.', 'VALIDATION');
  }
  const receipt = decodeReceipt(input.receipt);
  return withTransaction(db, async () => {
    const { org, member, subscription } = await membership(db, user, session);
    if (!['owner', 'admin'].includes(member.role)) {
      throw new HttpError(403, 'Only an owner or admin can submit a subscription payment.', 'FORBIDDEN');
    }
    const plan = await payablePlan(db, subscription);
    const open = await db.prepare(
      `SELECT id FROM manual_payment_requests WHERE organization_id = ? AND status IN ('pending', 'approved', 'otp_pending')`
    ).get(org.id);
    if (open) throw new HttpError(409, 'A payment request is already open for this workspace.', 'PAYMENT_OPEN');
    const id = randomUUID();
    await db.prepare(
      `INSERT INTO manual_payment_requests (
        id, organization_id, user_id, subscription_id, plan_id, amount_cents, currency, status,
        reference_id, receipt_name, receipt_mime, receipt_data, otp_attempts, resend_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'USD', 'pending', ?, ?, ?, ?, 0, 0, ?)`
    ).run(
      id,
      org.id,
      user.id,
      subscription.id,
      plan.id,
      plan.priceCents,
      referenceId,
      receipt?.name || '',
      receipt?.mime || '',
      receipt?.data || '',
      nowIso()
    );
    await recordEvent(db, org.id, subscription.id, 'manual_payment_submitted', { requestId: id, planId: plan.id });
    const row = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ? AND organization_id = ?').get(id, org.id);
    return { request: publicRequest(row, plan), instructions: instructions(plan) };
  });
}

export async function listManualPayments(db, user) {
  await assertPlatformAdmin(db, user);
  const rows = await db.prepare(
    `SELECT r.id, r.organization_id, r.plan_id, r.amount_cents, r.currency, r.status, r.reference_id,
            r.receipt_name, r.rejection_reason, r.created_at, r.reviewed_at, r.completed_at,
            o.name AS organization_name, u.email AS user_email
     FROM manual_payment_requests r
     JOIN organizations o ON o.id = r.organization_id
     JOIN users u ON u.id = r.user_id
     ORDER BY r.created_at DESC
     LIMIT 200`
  ).all();
  return {
    requests: rows.map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      userEmail: row.user_email,
      planId: row.plan_id,
      amountUsd: row.amount_cents / 100,
      currency: row.currency,
      status: row.status,
      referenceId: row.reference_id,
      hasReceipt: Boolean(row.receipt_name),
      rejectionReason: row.rejection_reason || '',
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at || '',
      completedAt: row.completed_at || '',
    })),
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

export async function approveManualPayment(db, admin, requestId) {
  await assertPlatformAdmin(db, admin);
  return withTransaction(db, async () => {
    const current = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(requestId);
    if (!current) throw new HttpError(404, 'Payment request not found.', 'NOT_FOUND');
    if (current.status !== 'pending') {
      throw new HttpError(409, 'This payment request was already reviewed.', 'PAYMENT_REVIEWED');
    }
    const marked = await db.prepare(
      `UPDATE manual_payment_requests SET reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'`
    ).run(admin.id, nowIso(), requestId);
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
    });
    const row = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(requestId);
    return { request: publicRequest(row, plan), emailDelivered: delivered };
  });
}

export async function rejectManualPayment(db, admin, requestId, reasonInput) {
  await assertPlatformAdmin(db, admin);
  const reason = clip(reasonInput, 500);
  if (reason.length < 3) throw new HttpError(400, 'Enter an internal rejection reason.', 'VALIDATION');
  return withTransaction(db, async () => {
    const updated = await db.prepare(
      `UPDATE manual_payment_requests
       SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = ?, otp_hash = NULL
       WHERE id = ? AND status = 'pending'`
    ).run(reason, admin.id, nowIso(), requestId);
    if (!updated.changes) throw new HttpError(409, 'Only a pending request can be rejected.', 'PAYMENT_REVIEWED');
    const row = await db.prepare('SELECT * FROM manual_payment_requests WHERE id = ?').get(requestId);
    await recordEvent(db, row.organization_id, row.subscription_id, 'manual_payment_rejected', { requestId });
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
