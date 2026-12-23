import { randomBytes, randomUUID } from 'node:crypto';
import { PAYMENT_METHODS, SALE_PAYMENT_METHODS } from '../shared/paymentMethods.js';
import { ALL_FEATURES, UNLIMITED_LIMITS } from '../shared/plans.js';
import { withTransaction } from './db.js';
import { sendMail } from './mail.js';
import {
  HttpError,
  addDays,
  addMonths,
  adminEmails,
  appOrigin,
  assertNoCardData,
  hashPassword,
  hmacHex,
  initials,
  newToken,
  normalizeEmail,
  nowIso,
  parseJson,
  passwordError,
  paymentsMode,
  safeEqualHex,
  secretHash,
  sha256,
  str,
  verifyPassword,
} from './security.js';

function plansEnforced() {
  return process.env.DUKAANOS_ENFORCE_PLANS === 'true';
}

export function parsePagination(query, { defaultLimit = 200, maxLimit = 500 } = {}) {
  const rawLimit = Number(query?.get?.('limit') ?? query?.limit);
  const rawOffset = Number(query?.get?.('offset') ?? query?.offset);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(Math.floor(rawLimit), maxLimit)
    : defaultLimit;
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0
    ? Math.floor(rawOffset)
    : 0;
  return { limit, offset };
}

function isWithinLimit(count, cap) {
  if (!plansEnforced()) return true;
  if (cap == null || cap === '' || !Number.isFinite(Number(cap))) return true;
  return count < Number(cap);
}

function hoursFromNow(hours) {
  return new Date(Date.now() + hours * 3600000).toISOString();
}

async function syncAdmin(db, user) {
  const should = adminEmails().includes(user.email) ? 1 : 0;
  if (Number(user.is_platform_admin) !== should) {
    await db.prepare('UPDATE users SET is_platform_admin = ?, updated_at = ? WHERE id = ?').run(should, nowIso(), user.id);
    user.is_platform_admin = should;
  }
  return user;
}

async function issueEmailToken(db, userId, purpose, hours) {
  const token = newToken();
  await db.prepare(
    `INSERT INTO email_tokens (id, user_id, purpose, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), userId, purpose, sha256(token), hoursFromNow(hours), nowIso());
  return token;
}

async function consumeEmailToken(db, token, purpose) {
  const row = await db.prepare('SELECT * FROM email_tokens WHERE token_hash = ? AND purpose = ?').get(sha256(token || ''), purpose);
  if (!row || row.used_at || new Date(row.expires_at) <= new Date()) return null;
  await db.prepare('UPDATE email_tokens SET used_at = ? WHERE id = ?').run(nowIso(), row.id);
  return row;
}

async function recordEvent(db, organizationId, subscriptionId, eventType, payload, idempotencyKey = null) {
  if (idempotencyKey) {
    const existing = await db.prepare('SELECT id FROM subscription_events WHERE idempotency_key = ?').get(idempotencyKey);
    if (existing) return false;
  }
  await db.prepare(
    `INSERT INTO subscription_events (id, organization_id, subscription_id, event_type, payload_json, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), organizationId, subscriptionId, eventType, JSON.stringify(payload || {}), idempotencyKey, nowIso());
  return true;
}

function readPlanRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    priceUsd: row.price_cents / 100,
    priceCents: row.price_cents,
    interval: row.billing_interval,
    trialDays: row.trial_days,
    audience: row.audience,
    description: row.description,
    popular: Boolean(row.popular),
    highlights: parseJson(row.highlights_json, []),
    features: parseJson(row.features_json, {}),
    limits: parseJson(row.limits_json, { members: 1, locations: 1, products: 0 }),
    active: Boolean(row.active),
  };
}

export async function readPlan(db, id) {
  return readPlanRow(await db.prepare('SELECT * FROM subscription_plans WHERE id = ?').get(id));
}

export async function listPublicPlans(db) {
  return (await db.prepare('SELECT * FROM subscription_plans WHERE active = 1 ORDER BY sort_order').all()).map(readPlanRow);
}

export function describePayments() {
  const mode = paymentsMode();
  const provider = process.env.PAYMENT_PROVIDER || '';
  const webhookReady = Boolean(process.env.PAYMENT_WEBHOOK_SECRET);
  return {
    mode,
    provider: provider || null,
    webhookConfigured: webhookReady,
    productionReady: mode === 'live' && webhookReady && Boolean(provider),
    message: mode === 'test'
      ? 'TEST MODE. A paid plan stays inactive until you submit the test confirmation phrase or a signed webhook is accepted. Nothing is charged.'
      : 'Live payments stay pending until a signed webhook confirms them. The browser never marks a payment successful.',
  };
}

async function toUser(db, user) {
  const profile = await db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(user.id);
  return {
    id: user.id,
    fullName: profile?.full_name || user.full_name,
    email: user.email,
    phone: profile?.phone || user.phone || '',
    avatarInitials: profile?.avatar_initials || initials(user.full_name),
    emailVerified: Boolean(user.email_verified_at),
    isPlatformAdmin: Boolean(user.is_platform_admin),
  };
}

function toBusiness(org) {
  return {
    id: org.id,
    name: org.name,
    type: org.business_type || '',
    location: org.location || '',
    currency: org.currency || 'PKR',
    taxRate: Number(org.tax_rate || 0),
    taxId: org.tax_id || '',
    phone: org.phone || '',
    email: org.email || '',
    address: org.address || '',
    fiscalYearStart: org.financial_year || 'January',
    cashBalance: Number(org.cash_balance || 0),
    country: org.country || '',
    language: org.language || 'en',
    status: org.status,
    isDemo: Boolean(org.is_demo),
    onboardingCompleted: Boolean(org.onboarding_completed),
  };
}

function toSubscription(sub, plan) {
  const daysLeft = sub.status === 'trialing' && sub.trial_end
    ? Math.max(0, Math.ceil((new Date(sub.trial_end).getTime() - Date.now()) / 86400000))
    : null;
  return {
    id: sub.id,
    planId: sub.plan_id,
    planName: plan?.name || sub.plan_id,
    priceUsd: plan ? plan.priceUsd : null,
    status: sub.status,
    trialStart: sub.trial_start,
    trialEnd: sub.trial_end,
    billingStart: sub.billing_start,
    nextBillingDate: sub.next_billing_date,
    expiresAt: sub.expires_at,
    paymentStatus: sub.payment_status,
    renewalStatus: sub.renewal_status,
    scheduledPlanId: sub.scheduled_plan_id,
    daysLeft,
    features: plan?.features || {},
    highlights: plan?.highlights || [],
    limits: plan?.limits || {},
  };
}

function toBillingPayment(row) {
  return {
    id: row.id,
    planId: row.plan_id,
    amountUsd: row.amount_cents / 100,
    currency: row.currency,
    status: row.status,
    mode: row.mode,
    provider: row.provider,
    providerReference: row.provider_reference,
    createdAt: row.created_at,
    confirmedAt: row.confirmed_at,
  };
}

async function refreshSubscription(db, sub) {
  if (!sub) return null;
  let status = sub.status;
  const now = new Date();
  if (status === 'trialing' && sub.trial_end && new Date(sub.trial_end) <= now) status = 'expired';
  if ((status === 'active' || status === 'cancelled') && sub.expires_at && new Date(sub.expires_at) <= now) {
    status = 'expired';
  }
  if (status !== sub.status) {
    await db.prepare('UPDATE subscriptions SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), sub.id);
    await recordEvent(db, sub.organization_id, sub.id, 'status_changed', { from: sub.status, to: status });
    sub.status = status;
  }
  return sub;
}

function accessModeOf(org, sub) {
  if (!org) return 'none';
  if (org.status === 'suspended') return 'blocked';
  if (!sub) return 'none';
  if (sub.status === 'trialing' || sub.status === 'active') return 'full';
  if (sub.status === 'pending_payment' && !sub.billing_start && !sub.trial_start) return 'setup';
  return 'readonly';
}

async function listBusinesses(db, userId) {
  const rows = await db.prepare(
    `SELECT o.*, m.role AS member_role FROM organizations o
     JOIN organization_members m ON m.organization_id = o.id
     WHERE m.user_id = ?
     ORDER BY o.created_at`
  ).all(userId);
  return rows.map((org) => ({ ...toBusiness(org), role: org.member_role || 'staff' }));
}

export async function sessionView(db, user, session) {
  await syncAdmin(db, user);
  const businesses = await listBusinesses(db, user.id);
  let orgId = session?.active_organization_id;
  if (orgId && !businesses.some((business) => business.id === orgId)) orgId = null;
  if (!orgId && businesses[0]) orgId = businesses[0].id;
  const org = orgId ? await db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId) : null;
  const membership = org
    ? await db.prepare('SELECT * FROM organization_members WHERE organization_id = ? AND user_id = ?').get(org.id, user.id)
    : null;
  let subscription = org ? await db.prepare('SELECT * FROM subscriptions WHERE organization_id = ?').get(org.id) : null;
  subscription = await refreshSubscription(db, subscription);
  const plan = subscription ? await readPlan(db, subscription.plan_id) : null;
  const rawAccessMode = accessModeOf(org, subscription);
  const enforce = plansEnforced();
  const unlocked = !enforce && org && rawAccessMode !== 'blocked';
  const accessMode = unlocked ? 'full' : rawAccessMode;
  const planFeatures = unlocked ? { ...ALL_FEATURES } : (plan?.features || {});
  const entitlements = unlocked
    ? { ...ALL_FEATURES }
    : (rawAccessMode === 'full' || rawAccessMode === 'readonly' ? planFeatures : {});
  const limits = unlocked
    ? { ...UNLIMITED_LIMITS }
    : (rawAccessMode === 'full' || rawAccessMode === 'readonly' ? (plan?.limits || {}) : {});
  const view = {
    user: await toUser(db, user),
    organization: org ? { ...toBusiness(org), role: membership?.role } : null,
    organizations: businesses,
    membership: membership ? { role: membership.role, organizationId: membership.organization_id } : null,
    subscription: subscription ? toSubscription(subscription, plan) : null,
    planFeatures,
    entitlements,
    limits,
    accessMode,
    plansUnlocked: !enforce,
    payments: describePayments(),
  };
  return {
    ...view,
    raw: { user, session, org, membership, subscription, plan, mode: view.accessMode },
  };
}

function publicView(ctx) {
  const { raw, ...view } = ctx;
  return view;
}

async function orgContext(db, user, session, { allowBlocked = false } = {}) {
  const ctx = await sessionView(db, user, session);
  if (!ctx.raw.org) {
    throw new HttpError(409, 'Choose a plan to create your workspace.', 'NO_ORGANIZATION');
  }
  if (ctx.accessMode === 'blocked' && !allowBlocked) {
    throw new HttpError(403, 'This workspace is suspended. Contact the platform administrator.', 'SUSPENDED');
  }
  return ctx;
}

function assertFeature(ctx, feature) {
  if (ctx.raw.org.status === 'suspended') {
    throw new HttpError(403, 'This workspace is suspended.', 'SUSPENDED');
  }
  if (ctx.raw.membership.role === 'viewer') {
    throw new HttpError(403, 'Your role can view records but cannot change them.', 'READ_ONLY');
  }
  if (!plansEnforced()) return;
  if (ctx.accessMode !== 'full') {
    throw new HttpError(403, 'An active subscription is required for this action.', 'SUBSCRIPTION_INACTIVE');
  }
  if (!ctx.entitlements?.[feature]) {
    throw new HttpError(403, 'This feature is not included in the current plan.', 'FEATURE_NOT_IN_PLAN');
  }
}

function assertReadable(ctx, feature) {
  if (ctx.raw.org.status === 'suspended' || ctx.accessMode === 'blocked') {
    throw new HttpError(403, 'This workspace is suspended.', 'SUSPENDED');
  }
  if (!plansEnforced()) return;
  if (ctx.accessMode !== 'full' && ctx.accessMode !== 'readonly') {
    throw new HttpError(403, 'An active subscription is required for this action.', 'SUBSCRIPTION_INACTIVE');
  }
  if (!ctx.entitlements?.[feature]) {
    throw new HttpError(403, 'This feature is not included in the current plan.', 'FEATURE_NOT_IN_PLAN');
  }
}

async function recordAudit(db, orgId, userId, action, entity, detail) {
  await db.prepare(
    `INSERT INTO audit_events (id, organization_id, user_id, action, entity, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), orgId, userId || null, action, entity || '', detail || '', nowIso());
}

function devUrl(pathAndQuery) {
  if (process.env.NODE_ENV === 'production') return undefined;
  return `${appOrigin()}${pathAndQuery}`;
}

async function deliverAccountMail(email, subject, url, label) {
  if (!url) return { delivered: false, code: 'SMTP_NOT_CONFIGURED' };
  return sendMail({
    to: email,
    subject,
    text: `${label}\n\n${url}\n\nThis link expires and can be used once.`,
  });
}

export async function registerUser(db, input) {
  const email = normalizeEmail(input.email);
  const fullName = str(input.fullName, 120);
  const businessName = str(input.businessName, 120);
  const businessType = str(input.businessType, 80);
  const country = str(input.country, 80);
  if (!email) throw new HttpError(400, 'Enter a valid business email.', 'VALIDATION');
  if (!fullName) throw new HttpError(400, 'Full name is required.', 'VALIDATION');
  if (!businessName || !businessType || !country) {
    throw new HttpError(400, 'Business name, type, and country are required.', 'VALIDATION');
  }
  const pwError = passwordError(input.password);
  if (pwError) throw new HttpError(400, pwError, 'VALIDATION');
  const planId = str(input.planId, 40);
  if (planId && !(await readPlan(db, planId))?.active) {
    throw new HttpError(400, 'That plan is not available. Choose one from the pricing page.', 'PLAN_NOT_FOUND');
  }
  if (await db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_IN_USE');
  }
  const passwordHash = await hashPassword(input.password);
  const id = randomUUID();
  const ts = nowIso();
  await withTransaction(db, async () => {
    await db.prepare(
      `INSERT INTO users (id, full_name, email, password_hash, is_platform_admin, signup_draft, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      fullName,
      email,
      passwordHash,
      adminEmails().includes(email) ? 1 : 0,
      JSON.stringify({ businessName, businessType, country, ...(planId ? { planId } : {}) }),
      ts,
      ts
    );
    await db.prepare(
      `INSERT INTO profiles (user_id, full_name, avatar_initials, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`
    ).run(id, fullName, initials(fullName), ts, ts);
  });
  const token = await issueEmailToken(db, id, 'verify', 24);
  const verificationUrl = `${appOrigin()}/verify-email?token=${encodeURIComponent(token)}`;
  const devVerificationUrl = devUrl(`/verify-email?token=${encodeURIComponent(token)}`);
  if (process.env.NODE_ENV !== 'production') console.info(`[dukaanos] verification link issued for ${email}`);
  const emailDelivery = await deliverAccountMail(email, 'Verify your DukaanOS email', verificationUrl, 'Verify your email to sign in.');
  return { ok: true, email, planId: planId || null, devVerificationUrl, emailDelivery };
}

function currencyForCountry(country) {
  const key = String(country || '').trim().toLowerCase();
  if (key === 'pakistan') return 'PKR';
  if (key === 'united arab emirates') return 'AED';
  if (key === 'united kingdom') return 'GBP';
  return 'USD';
}

async function provisionWorkspace(db, user) {
  const existing = await db.prepare(
    'SELECT organization_id FROM organization_members WHERE user_id = ? ORDER BY created_at LIMIT 1'
  ).get(user.id);
  if (existing) return await db.prepare('SELECT * FROM organizations WHERE id = ?').get(existing.organization_id);
  const draft = parseJson(user.signup_draft, {});
  const org = await createOrganization(db, user, draft);
  const country = str(draft.country, 80);
  await db.prepare(
    'UPDATE organizations SET onboarding_completed = 1, location = ?, currency = ?, updated_at = ? WHERE id = ?'
  ).run(country, currencyForCountry(country), nowIso(), org.id);
  const saved = await db.prepare('SELECT * FROM organizations WHERE id = ?').get(org.id);
  await attachSignupPlan(db, user, saved, draft.planId);
  return saved;
}

async function attachSignupPlan(db, user, org, planId) {
  const selected = str(planId, 40) || (!plansEnforced() ? 'trial' : '');
  if (!selected) return;
  const plan = await readPlan(db, selected);
  if (!plan?.active) throw new HttpError(400, 'That plan is not available.', 'PLAN_NOT_FOUND');
  if (await db.prepare('SELECT id FROM subscriptions WHERE organization_id = ?').get(org.id)) return;
  const ts = nowIso();
  if (plan.id === 'trial') {
    if (!plansEnforced()) {
      const subId = randomUUID();
      await db.prepare(
        `INSERT INTO subscriptions (
          id, organization_id, plan_id, status, billing_start,
          payment_status, renewal_status, provider, created_at, updated_at
        ) VALUES (?, ?, 'trial', 'active', ?, 'none', 'none', 'none', ?, ?)`
      ).run(subId, org.id, ts, ts, ts);
      await recordEvent(db, org.id, subId, 'free_plan_activated', { unlocked: true });
      return;
    }
    if (await db.prepare('SELECT email FROM trial_claims WHERE email = ?').get(user.email)) {
      throw new HttpError(409, 'This email has already used the one-time free trial.', 'TRIAL_ALREADY_USED');
    }
    const trialEnd = addDays(ts, plan.trialDays || 7);
    const subId = randomUUID();
    await db.prepare(
      `INSERT INTO subscriptions (
        id, organization_id, plan_id, status, trial_start, trial_end, expires_at,
        payment_status, renewal_status, provider, created_at, updated_at
      ) VALUES (?, ?, 'trial', 'trialing', ?, ?, ?, 'none', 'none', 'none', ?, ?)`
    ).run(subId, org.id, ts, trialEnd, trialEnd, ts, ts);
    await db.prepare('INSERT INTO trial_claims (email, user_id, organization_id, claimed_at) VALUES (?, ?, ?, ?)').run(
      user.email,
      user.id,
      org.id,
      ts
    );
    await recordEvent(db, org.id, subId, 'trial_started', { trialEnd });
    return;
  }
  const subId = randomUUID();
  await db.prepare(
    `INSERT INTO subscriptions (
      id, organization_id, plan_id, status, payment_status, renewal_status, provider, created_at, updated_at
    ) VALUES (?, ?, ?, 'pending_payment', 'unpaid', 'pending', ?, ?, ?)`
  ).run(subId, org.id, plan.id, paymentsMode() === 'test' ? 'test' : 'unconfigured', ts, ts);
  await insertPendingPayment(db, org.id, subId, plan);
  await recordEvent(db, org.id, subId, 'payment_pending', { planId: plan.id });
}

export async function verifyEmail(db, token) {
  const clean = String(token ?? '').trim();
  if (!clean) throw new HttpError(400, 'This verification link is missing a token.', 'MISSING_TOKEN');
  return await withTransaction(db, async () => {
    const row = await db.prepare('SELECT * FROM email_tokens WHERE token_hash = ? AND purpose = ?').get(sha256(clean), 'verify');
    if (!row) throw new HttpError(400, 'This verification link is invalid.', 'INVALID_TOKEN');
    const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
    if (!user) throw new HttpError(400, 'This verification link is not linked to an account.', 'INVALID_TOKEN');
    if (row.used_at && user.email_verified_at) {
      await provisionWorkspace(db, user);
      return { verified: true, alreadyVerified: true, email: user.email };
    }
    if (new Date(row.expires_at) <= new Date()) {
      throw new HttpError(400, 'This verification link has expired. Request a new one.', 'EXPIRED_TOKEN');
    }
    if (row.used_at) throw new HttpError(400, 'This verification link has already been used.', 'USED_TOKEN');
    const ts = nowIso();
    const updated = await db.prepare('UPDATE email_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').run(ts, row.id);
    if (!updated.changes) {
      const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
      if (fresh?.email_verified_at) {
        await provisionWorkspace(db, fresh);
        return { verified: true, alreadyVerified: true, email: fresh.email };
      }
      throw new HttpError(400, 'This verification link has already been used.', 'USED_TOKEN');
    }
    await db.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?').run(ts, ts, user.id);
    user.email_verified_at = user.email_verified_at || ts;
    const org = await provisionWorkspace(db, user);
    return { verified: true, email: user.email, organizationId: org.id };
  });
}

export async function resendVerification(db, emailInput) {
  const email = normalizeEmail(emailInput);
  const user = email ? await db.prepare('SELECT * FROM users WHERE email = ?').get(email) : null;
  let devVerificationUrl;
  let emailDelivery = { delivered: false, code: 'SMTP_NOT_CONFIGURED' };
  if (user && !user.email_verified_at) {
    const token = await issueEmailToken(db, user.id, 'verify', 24);
    const verificationUrl = `${appOrigin()}/verify-email?token=${encodeURIComponent(token)}`;
    devVerificationUrl = devUrl(`/verify-email?token=${encodeURIComponent(token)}`);
    emailDelivery = await deliverAccountMail(email, 'Verify your DukaanOS email', verificationUrl, 'Verify your email to sign in.');
  }
  return {
    ok: true,
    message: 'If the account exists and is unverified, a new link is ready.',
    devVerificationUrl,
    emailDelivery,
  };
}

export async function loginUser(db, emailInput, password) {
  const email = normalizeEmail(emailInput);
  const user = email ? await db.prepare('SELECT * FROM users WHERE email = ?').get(email) : null;
  const ok = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect.', 'BAD_CREDENTIALS');
  if (!user.email_verified_at) {
    throw new HttpError(403, 'Verify your email before signing in.', 'EMAIL_UNVERIFIED');
  }
  await syncAdmin(db, user);
  await withTransaction(db, async () => await provisionWorkspace(db, user));
  const token = newToken();
  const ts = nowIso();
  const member = await db.prepare(
    'SELECT organization_id FROM organization_members WHERE user_id = ? ORDER BY created_at LIMIT 1'
  ).get(user.id);
  const sessionId = randomUUID();
  await db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, active_organization_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(sessionId, user.id, secretHash(token), member?.organization_id || null, addDays(ts, 14), ts);
  const session = await db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
  return { token, view: publicView(await sessionView(db, user, session)) };
}

export async function refreshSession(db, token) {
  const auth = await readAuth(db, token);
  if (!auth) throw new HttpError(401, 'Sign in required.', 'UNAUTHENTICATED');
  const next = newToken();
  const ts = nowIso();
  await db.prepare('UPDATE sessions SET token_hash = ?, expires_at = ? WHERE id = ?').run(
    secretHash(next),
    addDays(ts, 14),
    auth.session.id
  );
  return { token: next, view: auth.view };
}

export async function logoutUser(db, token) {
  if (!token) return;
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(secretHash(token));
}

export async function readAuth(db, token) {
  if (!token) return null;
  const session = await db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(secretHash(token));
  if (!session) return null;
  if (new Date(session.expires_at) <= new Date()) {
    await db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
    return null;
  }
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id);
  if (!user) return null;
  return { user, session, view: publicView(await sessionView(db, user, session)) };
}

export async function requestPasswordReset(db, emailInput) {
  const email = normalizeEmail(emailInput);
  const user = email ? await db.prepare('SELECT * FROM users WHERE email = ?').get(email) : null;
  let devResetUrl;
  let emailDelivery = { delivered: false, code: 'SMTP_NOT_CONFIGURED' };
  if (user) {
    const token = await issueEmailToken(db, user.id, 'reset', 1);
    const resetUrl = `${appOrigin()}/reset-password?token=${encodeURIComponent(token)}`;
    devResetUrl = devUrl(`/reset-password?token=${encodeURIComponent(token)}`);
    if (devResetUrl) console.info(`[dukaanos] password reset link for ${email}: ${devResetUrl}`);
    emailDelivery = await deliverAccountMail(email, 'Reset your DukaanOS password', resetUrl, 'Reset your password.');
  }
  return {
    ok: true,
    message: 'If an account exists for that email, a reset link is ready.',
    devResetUrl,
    emailDelivery,
  };
}

export async function resetPassword(db, token, password) {
  const pwError = passwordError(password);
  if (pwError) throw new HttpError(400, pwError, 'VALIDATION');
  const row = await consumeEmailToken(db, token, 'reset');
  if (!row) throw new HttpError(400, 'This reset link is invalid or expired.', 'BAD_TOKEN');
  const passwordHash = await hashPassword(password);
  await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, nowIso(), row.user_id);
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
  return { ok: true };
}

export async function updateAccount(db, user, input) {
  const fullName = str(input.fullName ?? input.name, 120);
  if (!fullName) throw new HttpError(400, 'Full name is required.', 'VALIDATION');
  const phone = str(input.phone, 40);
  const ts = nowIso();
  await db.prepare('UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?').run(fullName, phone, ts, user.id);
  await db.prepare('UPDATE profiles SET full_name = ?, phone = ?, avatar_initials = ?, updated_at = ? WHERE user_id = ?').run(
    fullName,
    phone,
    initials(fullName),
    ts,
    user.id
  );
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  return await toUser(db, fresh);
}

export async function changePassword(db, user, currentPassword, nextPassword) {
  const pwError = passwordError(nextPassword);
  if (pwError) throw new HttpError(400, pwError, 'VALIDATION');
  const ok = await verifyPassword(currentPassword || '', user.password_hash);
  if (!ok) throw new HttpError(400, 'Current password is incorrect.', 'BAD_PASSWORD');
  const passwordHash = await hashPassword(nextPassword);
  await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, nowIso(), user.id);
  return { ok: true };
}

async function createOrganization(db, user, draft) {
  const id = randomUUID();
  const ts = nowIso();
  const country = str(draft.country, 80);
  const currency = currencyForCountry(country);
  await db.prepare(
    `INSERT INTO organizations (
      id, name, business_type, country, currency, language, financial_year, status,
      owner_user_id, is_demo, onboarding_completed, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'en', 'January', 'active', ?, 0, 0, ?, ?)`
  ).run(id, str(draft.businessName, 120) || 'My business', str(draft.businessType, 80), country, currency, user.id, ts, ts);
  await db.prepare(
    `INSERT INTO organization_members (id, organization_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)`
  ).run(randomUUID(), id, user.id, ts);
  await db.prepare(
    `INSERT INTO business_settings (organization_id, locations_json, updated_at) VALUES (?, '[]', ?)`
  ).run(id, ts);
  return await db.prepare('SELECT * FROM organizations WHERE id = ?').get(id);
}

async function insertPendingPayment(db, orgId, subscriptionId, plan) {
  await db.prepare(
    `UPDATE billing_payments SET status = 'failed', confirmed_at = ? WHERE organization_id = ? AND status = 'pending'`
  ).run(nowIso(), orgId);
  const id = randomUUID();
  await db.prepare(
    `INSERT INTO billing_payments (
      id, organization_id, subscription_id, plan_id, amount_cents, currency, status, mode, provider, created_at
    ) VALUES (?, ?, ?, ?, ?, 'USD', 'pending', ?, ?, ?)`
  ).run(
    id,
    orgId,
    subscriptionId,
    plan.id,
    plan.priceCents,
    paymentsMode(),
    paymentsMode() === 'test' ? 'test' : (process.env.PAYMENT_PROVIDER || 'unconfigured'),
    nowIso()
  );
  return await db.prepare('SELECT * FROM billing_payments WHERE id = ?').get(id);
}

async function paymentForMember(db, user, session, paymentId) {
  const ctx = await orgContext(db, user, session, { allowBlocked: true });
  const payment = await db.prepare(
    'SELECT * FROM billing_payments WHERE id = ? AND organization_id = ?'
  ).get(paymentId, ctx.raw.org.id);
  return { ctx, payment };
}

async function activatePayment(db, payment, source) {
  if (payment.status === 'succeeded') return { already: true };
  if (payment.status !== 'pending') {
    throw new HttpError(409, 'This checkout is no longer payable.', 'PAYMENT_SUPERSEDED');
  }
  const plan = await readPlan(db, payment.plan_id);
  if (!plan) throw new HttpError(404, 'Plan not found.', 'PLAN_NOT_FOUND');
  const ts = nowIso();
  const expires = addMonths(ts, 1);
  await db.prepare(
    `UPDATE billing_payments SET status = 'succeeded', confirmed_at = ?, provider_reference = ? WHERE id = ?`
  ).run(ts, source, payment.id);
  await db.prepare(
    `UPDATE subscriptions SET
      plan_id = ?, status = 'active', billing_start = COALESCE(billing_start, ?), next_billing_date = ?, expires_at = ?,
      payment_status = ?, renewal_status = 'manual', provider = ?, provider_subscription_ref = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    plan.id,
    ts,
    expires,
    expires,
    paymentsMode() === 'test' ? 'test_paid' : 'paid',
    payment.mode === 'test' ? 'test' : (payment.provider || 'webhook'),
    payment.id,
    ts,
    payment.subscription_id
  );
  await recordEvent(db, payment.organization_id, payment.subscription_id, 'payment_succeeded', {
    paymentId: payment.id,
    source,
    planId: plan.id,
  }, `payment:${payment.id}`);
  return { already: false, paymentId: payment.id, planId: plan.id };
}

async function assertNoOpenManualPayment(db, orgId) {
  const open = await db.prepare(
    `SELECT id FROM manual_payment_requests WHERE organization_id = ? AND status IN ('pending', 'approved', 'otp_pending')`
  ).get(orgId);
  if (open) {
    throw new HttpError(409, 'A payment request is already open. Wait for review before changing the plan.', 'PAYMENT_OPEN');
  }
}

export async function selectPlan(db, user, session, planId) {
  if (!user.email_verified_at) {
    throw new HttpError(403, 'Verify your email before choosing a plan.', 'EMAIL_UNVERIFIED');
  }
  const plan = await readPlan(db, planId);
  if (!plan || !plan.active) throw new HttpError(404, 'Plan not found.', 'PLAN_NOT_FOUND');
  return await withTransaction(db, async () => {
    let org = null;
    const existingMember = await db.prepare(
      'SELECT organization_id FROM organization_members WHERE user_id = ? ORDER BY created_at LIMIT 1'
    ).get(user.id);
    if (existingMember) {
      org = await db.prepare('SELECT * FROM organizations WHERE id = ?').get(existingMember.organization_id);
    } else {
      org = await createOrganization(db, user, parseJson(user.signup_draft, {}));
    }
    await db.prepare('UPDATE sessions SET active_organization_id = ? WHERE user_id = ?').run(org.id, user.id);
    await assertNoOpenManualPayment(db, org.id);
    let sub = await db.prepare('SELECT * FROM subscriptions WHERE organization_id = ?').get(org.id);
    sub = await refreshSubscription(db, sub);

    if (plan.id === 'trial') {
      if (!plansEnforced()) {
        const ts = nowIso();
        if (!sub) {
          const subId = randomUUID();
          await db.prepare(
            `INSERT INTO subscriptions (
              id, organization_id, plan_id, status, billing_start,
              payment_status, renewal_status, provider, created_at, updated_at
            ) VALUES (?, ?, 'trial', 'active', ?, 'none', 'none', 'none', ?, ?)`
          ).run(subId, org.id, ts, ts, ts);
          sub = { id: subId };
        } else if (['pending_payment', 'expired', 'cancelled', 'trialing'].includes(sub.status)) {
          await db.prepare(
            `UPDATE subscriptions SET plan_id = 'trial', status = 'active', billing_start = COALESCE(billing_start, ?),
              payment_status = 'none', updated_at = ? WHERE id = ?`
          ).run(ts, ts, sub.id);
        }
        await recordEvent(db, org.id, sub.id, 'free_plan_activated', { unlocked: true });
        return { next: org.onboarding_completed ? 'dashboard' : 'onboarding', organizationId: org.id };
      }
      if (sub && !['pending_payment'].includes(sub.status)) {
        throw new HttpError(409, 'This workspace already has a subscription. Renew or change it from billing.', 'TRIAL_UNAVAILABLE');
      }
      const claim = await db.prepare('SELECT email FROM trial_claims WHERE email = ?').get(user.email);
      if (claim) {
        throw new HttpError(409, 'This email has already used the one-time free trial.', 'TRIAL_ALREADY_USED');
      }
      const ts = nowIso();
      const trialEnd = addDays(ts, plan.trialDays || 7);
      if (!sub) {
        const subId = randomUUID();
        await db.prepare(
          `INSERT INTO subscriptions (
            id, organization_id, plan_id, status, trial_start, trial_end, expires_at,
            payment_status, renewal_status, provider, created_at, updated_at
          ) VALUES (?, ?, 'trial', 'trialing', ?, ?, ?, 'none', 'none', 'none', ?, ?)`
        ).run(subId, org.id, ts, trialEnd, trialEnd, ts, ts);
        sub = { id: subId };
      } else {
        await db.prepare(
          `UPDATE subscriptions SET plan_id = 'trial', status = 'trialing', trial_start = ?, trial_end = ?, expires_at = ?,
            payment_status = 'none', updated_at = ? WHERE id = ?`
        ).run(ts, trialEnd, trialEnd, ts, sub.id);
      }
      await db.prepare('INSERT INTO trial_claims (email, user_id, organization_id, claimed_at) VALUES (?, ?, ?, ?)').run(
        user.email,
        user.id,
        org.id,
        ts
      );
      await recordEvent(db, org.id, sub.id, 'trial_started', { trialEnd });
      return { next: 'onboarding', organizationId: org.id };
    }

    const ts = nowIso();
    if (!sub) {
      const subId = randomUUID();
      await db.prepare(
        `INSERT INTO subscriptions (
          id, organization_id, plan_id, status, payment_status, renewal_status, provider, created_at, updated_at
        ) VALUES (?, ?, ?, 'pending_payment', 'unpaid', 'pending', ?, ?, ?)`
      ).run(subId, org.id, plan.id, paymentsMode() === 'test' ? 'test' : 'unconfigured', ts, ts);
      sub = { id: subId, status: 'pending_payment', billing_start: null };
    } else if (sub.status === 'pending_payment' && !sub.billing_start) {
      await db.prepare('UPDATE subscriptions SET plan_id = ?, updated_at = ? WHERE id = ?').run(plan.id, ts, sub.id);
    } else if (!plansEnforced() && sub.plan_id === 'trial' && plan.id !== 'trial') {
      await db.prepare(
        `UPDATE subscriptions SET plan_id = ?, status = 'pending_payment', payment_status = 'unpaid',
          renewal_status = 'pending', updated_at = ? WHERE id = ?`
      ).run(plan.id, ts, sub.id);
    } else if (['expired', 'cancelled', 'past_due'].includes(sub.status)) {
      // Keep the expired/cancelled status until payment is verified so data stays readable.
    } else {
      throw new HttpError(409, 'Use billing to change an active subscription.', 'ALREADY_SUBSCRIBED');
    }
    const payment = await insertPendingPayment(db, org.id, sub.id, plan);
    await recordEvent(db, org.id, sub.id, 'payment_pending', { paymentId: payment.id, planId: plan.id });
    return {
      next: org.onboarding_completed ? 'checkout' : 'onboarding',
      organizationId: org.id,
      payment: toBillingPayment(payment),
    };
  });
}

export async function confirmTestPayment(db, user, session, paymentId, acknowledgement) {
  if (paymentsMode() !== 'test') {
    throw new HttpError(403, 'Test confirmation is disabled. Paid plans activate only after a verified webhook.', 'TEST_MODE_DISABLED');
  }
  if (acknowledgement !== 'CONFIRM TEST PAYMENT') {
    throw new HttpError(400, 'Type CONFIRM TEST PAYMENT to record a test payment. This does not charge a card.', 'TEST_ACK_REQUIRED');
  }
  const { payment } = await paymentForMember(db, user, session, paymentId);
  if (!payment) throw new HttpError(404, 'Payment not found.', 'NOT_FOUND');
  if (payment.mode !== 'test') {
    throw new HttpError(403, 'This payment cannot be confirmed in test mode.', 'TEST_MODE_DISABLED');
  }
  return await withTransaction(db, async () => await activatePayment(db, payment, 'test-confirmation'));
}

export async function applyWebhook(db, rawBody, signature) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET || '';
  if (!secret) {
    throw new HttpError(503, 'PAYMENT_WEBHOOK_SECRET is not configured. The payment was not applied.', 'WEBHOOK_UNCONFIGURED');
  }
  const expected = hmacHex(secret, rawBody);
  if (!safeEqualHex(expected, String(signature || ''))) {
    throw new HttpError(401, 'Invalid webhook signature.', 'BAD_SIGNATURE');
  }
  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    throw new HttpError(400, 'Invalid webhook body.', 'BAD_WEBHOOK');
  }
  const eventId = str(body.id, 160);
  const paymentId = str(body.paymentId, 80);
  if (!eventId || !paymentId) throw new HttpError(400, 'Webhook id and paymentId are required.', 'BAD_WEBHOOK');
  const key = `webhook:${eventId}`;
  if (await db.prepare('SELECT id FROM subscription_events WHERE idempotency_key = ?').get(key)) {
    return { duplicate: true };
  }
  const payment = await db.prepare('SELECT * FROM billing_payments WHERE id = ?').get(paymentId);
  if (!payment) throw new HttpError(404, 'Payment not found.', 'NOT_FOUND');
  return await withTransaction(db, async () => {
    if (await db.prepare('SELECT id FROM subscription_events WHERE idempotency_key = ?').get(key)) {
      return { duplicate: true };
    }
    let result;
    if (body.status === 'failed') {
      await db.prepare(`UPDATE billing_payments SET status = 'failed', confirmed_at = ? WHERE id = ? AND status = 'pending'`).run(nowIso(), payment.id);
      await db.prepare(`UPDATE subscriptions SET payment_status = 'failed', updated_at = ? WHERE id = ?`).run(nowIso(), payment.subscription_id);
      result = { ok: true, status: 'failed' };
    } else if (body.status === 'succeeded') {
      const current = await db.prepare('SELECT * FROM billing_payments WHERE id = ?').get(payment.id);
      result = await activatePayment(db, current, `webhook:${eventId}`);
    } else {
      throw new HttpError(400, 'Unsupported webhook status.', 'BAD_WEBHOOK');
    }
    await recordEvent(db, payment.organization_id, payment.subscription_id, 'webhook_received', {
      paymentId,
      status: body.status,
    }, key);
    return result;
  });
}

export async function changePlan(db, user, session, planId) {
  const ctx = await orgContext(db, user, session, { allowBlocked: true });
  if (!['owner', 'admin'].includes(ctx.raw.membership.role)) {
    throw new HttpError(403, 'Only an owner or admin can change the plan.', 'FORBIDDEN');
  }
  const plan = await readPlan(db, planId);
  if (!plan || !plan.active || plan.id === 'trial') {
    throw new HttpError(400, 'Choose a paid plan.', 'PLAN_NOT_FOUND');
  }
  const sub = ctx.raw.subscription;
  if (!sub) throw new HttpError(409, 'Choose a plan first.', 'NO_SUBSCRIPTION');
  await assertNoOpenManualPayment(db, ctx.raw.org.id);
  if (plan.id === sub.plan_id && sub.status === 'active') {
    throw new HttpError(400, 'That is already the current plan.', 'SAME_PLAN');
  }
  const current = await readPlan(db, sub.plan_id);
  if ((plan.priceCents || 0) > (current?.priceCents || 0) || ['expired', 'cancelled', 'past_due', 'pending_payment'].includes(sub.status)) {
    const payment = await insertPendingPayment(db, ctx.raw.org.id, sub.id, plan);
    await recordEvent(db, ctx.raw.org.id, sub.id, 'upgrade_pending', { planId: plan.id, paymentId: payment.id });
    return { next: 'checkout', changed: false, payment: toBillingPayment(payment) };
  }
  await db.prepare('UPDATE subscriptions SET plan_id = ?, updated_at = ? WHERE id = ?').run(plan.id, nowIso(), sub.id);
  await recordEvent(db, ctx.raw.org.id, sub.id, 'downgraded', { planId: plan.id });
  return { next: 'billing', changed: true };
}

export async function cancelSubscription(db, user, session) {
  const ctx = await orgContext(db, user, session, { allowBlocked: true });
  if (!['owner', 'admin'].includes(ctx.raw.membership.role)) {
    throw new HttpError(403, 'Only an owner or admin can cancel billing.', 'FORBIDDEN');
  }
  const sub = ctx.raw.subscription;
  if (!sub) throw new HttpError(404, 'No subscription to cancel.', 'NO_SUBSCRIPTION');
  await db.prepare(
    `UPDATE subscriptions SET status = 'cancelled', renewal_status = 'cancelled', updated_at = ? WHERE id = ?`
  ).run(nowIso(), sub.id);
  await recordEvent(db, ctx.raw.org.id, sub.id, 'cancelled', {});
  return { status: 'cancelled' };
}

export async function billingSummary(db, user, session) {
  const ctx = await orgContext(db, user, session, { allowBlocked: true });
  const payments = (await db.prepare(
    'SELECT * FROM billing_payments WHERE organization_id = ? ORDER BY created_at DESC'
  ).all(ctx.raw.org.id)).map(toBillingPayment);
  const members = await db.prepare(
    `SELECT m.role, u.email, u.full_name, m.created_at
     FROM organization_members m JOIN users u ON u.id = m.user_id
     WHERE m.organization_id = ? ORDER BY m.created_at`
  ).all(ctx.raw.org.id);
  return {
    ...publicView(ctx),
    history: payments,
    members: members.map((member) => ({
      role: member.role,
      email: member.email,
      fullName: member.full_name,
      createdAt: member.created_at,
    })),
    plans: await listPublicPlans(db),
  };
}

const CURRENCIES = new Set(['PKR', 'USD', 'AED', 'GBP', 'EUR']);
const YEARS = new Set(['January', 'April', 'July']);
const LANGUAGES = new Set(['en', 'ur']);

export async function completeOnboarding(db, user, session, input) {
  const ctx = await orgContext(db, user, session, { allowBlocked: false });
  if (ctx.raw.membership.role === 'viewer') {
    throw new HttpError(403, 'Your role cannot edit the workspace.', 'READ_ONLY');
  }
  if (ctx.accessMode === 'readonly') {
    throw new HttpError(403, 'Renew the subscription before changing workspace setup.', 'SUBSCRIPTION_INACTIVE');
  }
  const name = str(input.businessName, 120);
  const businessType = str(input.businessType, 80);
  const country = str(input.country, 80);
  if (!name || !businessType || !country) {
    throw new HttpError(400, 'Business name, type, and country are required.', 'VALIDATION');
  }
  const currency = CURRENCIES.has(input.currency) ? input.currency : (country.toLowerCase() === 'pakistan' ? 'PKR' : 'USD');
  const language = LANGUAGES.has(input.language) ? input.language : 'en';
  const financialYear = YEARS.has(input.financialYear) ? input.financialYear : 'January';
  const ts = nowIso();
  await db.prepare(
    `UPDATE organizations SET
      name = ?, business_type = ?, address = ?, country = ?, currency = ?, phone = ?,
      financial_year = ?, language = ?, location = ?, updated_at = ?, onboarding_completed = 1
     WHERE id = ?`
  ).run(
    name,
    businessType,
    str(input.address, 240),
    country,
    currency,
    str(input.phone, 40),
    financialYear,
    language,
    str(input.location || input.address, 120),
    ts,
    ctx.raw.org.id
  );
  return { ok: true, next: ctx.raw.subscription?.status === 'pending_payment' ? 'checkout' : 'dashboard' };
}

function mapProduct(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category || '',
    sku: row.sku,
    barcode: row.barcode || '',
    purchasePrice: Number(row.purchase_price || 0),
    sellingPrice: Number(row.selling_price || 0),
    stock: Number(row.stock || 0),
    minStock: Number(row.min_stock || 0),
    unit: row.unit || 'Piece',
    soldUnits: Number(row.sold_units || 0),
    status: row.status || 'Active',
  };
}

function mapCustomer(row) {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contact_name || '',
    phone: row.phone || '',
    email: row.email || '',
    city: row.city || '',
    address: row.address || '',
    totalPurchases: Number(row.total_purchases || 0),
    outstandingBalance: Number(row.outstanding_balance || 0),
    creditLimit: Number(row.credit_limit || 0),
    ordersCount: Number(row.orders_count || 0),
    lastOrderDate: row.last_order_date || '',
    segment: row.segment || '',
    notes: row.notes || '',
  };
}

function mapSupplier(row) {
  return {
    id: row.id,
    name: row.name,
    contactPerson: row.contact_person || '',
    phone: row.phone || '',
    email: row.email || '',
    city: row.city || '',
    category: row.category || '',
    totalSupplied: Number(row.total_supplied || 0),
    outstandingPayable: Number(row.outstanding_payable || 0),
    leadTimeDays: Number(row.lead_time_days || 0),
    paymentTerms: row.payment_terms || '',
    lastPurchaseDate: row.last_purchase_date || '',
    rating: row.rating == null ? null : Number(row.rating),
  };
}

function mapSale(row) {
  return {
    id: row.id,
    date: row.date,
    customerId: row.customer_id,
    customerName: row.customer_name,
    items: parseJson(row.items_json, []),
    discount: Number(row.discount || 0),
    taxRate: Number(row.tax_rate || 0),
    paymentMethod: row.payment_method || '',
    status: row.status,
    createdAt: row.created_at || '',
  };
}

function mapPurchase(row) {
  return {
    id: row.id,
    date: row.date,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    items: parseJson(row.items_json, []),
    totalCost: Number(row.total_cost || 0),
    paymentStatus: row.payment_status,
    notes: row.notes || '',
    stockReceived: Number(row.stock_received ?? 1) === 1,
  };
}

function mapExpense(row) {
  return {
    id: row.id,
    date: row.date,
    category: row.category || '',
    title: row.title,
    vendor: row.vendor || '',
    paymentMethod: row.payment_method || '',
    amount: Number(row.amount || 0),
    status: row.status,
  };
}

function mapPayment(row) {
  const receipt = row.file_name
    ? { name: row.file_name, size: Number(row.file_size || 0), type: row.mime_type || '', uploadedAt: row.receipt_uploaded_at || '' }
    : null;
  return {
    id: row.id,
    direction: row.direction,
    partyType: row.party_type,
    partyId: row.party_id,
    partyName: row.party_name,
    partyContact: row.party_contact || '',
    linkedDocId: row.linked_doc_id || '',
    transactionAmount: Number(row.transaction_amount || 0),
    amountReceived: Number(row.amount_received || 0),
    amountPaid: Number(row.amount_paid || 0),
    paymentMethod: row.payment_method || '',
    channelDetails: row.channel_details || '',
    referenceId: row.reference_id || '',
    date: row.date,
    time: row.time || '',
    status: row.status,
    notes: row.notes || '',
    receipt,
  };
}

async function listProducts(db, orgId, { limit = 500, offset = 0 } = {}) {
  return (await db.prepare(
    `SELECT p.*, i.stock, i.min_stock, i.sold_units
     FROM products p JOIN inventory i ON i.product_id = p.id
     WHERE p.organization_id = ? ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
  ).all(orgId, limit, offset)).map(mapProduct);
}

async function listCustomers(db, orgId, { limit = 500, offset = 0 } = {}) {
  return (await db.prepare(
    'SELECT * FROM customers WHERE organization_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?'
  ).all(orgId, limit, offset)).map(mapCustomer);
}

async function listSuppliers(db, orgId, { limit = 500, offset = 0 } = {}) {
  return (await db.prepare(
    'SELECT * FROM suppliers WHERE organization_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?'
  ).all(orgId, limit, offset)).map(mapSupplier);
}

async function listSales(db, orgId, { limit = 500, offset = 0 } = {}) {
  return (await db.prepare(
    'SELECT * FROM sales WHERE organization_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?'
  ).all(orgId, limit, offset)).map(mapSale);
}

async function listPurchases(db, orgId, { limit = 500, offset = 0 } = {}) {
  return (await db.prepare(
    'SELECT * FROM purchases WHERE organization_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?'
  ).all(orgId, limit, offset)).map(mapPurchase);
}

async function listMovements(db, orgId, { limit = 100, offset = 0 } = {}) {
  return await db.prepare(
    `SELECT a.id, a.product_id AS productId, p.name AS productName, a.delta, a.reason, a.created_at AS createdAt
     FROM inventory_adjustments a
     JOIN products p ON p.id = a.product_id AND p.organization_id = a.organization_id
     WHERE a.organization_id = ?
     ORDER BY a.created_at DESC
     LIMIT ? OFFSET ?`
  ).all(orgId, limit, offset);
}

async function listExpenses(db, orgId, { limit = 500, offset = 0 } = {}) {
  return (await db.prepare(
    'SELECT * FROM expenses WHERE organization_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?'
  ).all(orgId, limit, offset)).map(mapExpense);
}

async function listPayments(db, orgId, { limit = 500, offset = 0 } = {}) {
  return (await db.prepare(
    `SELECT p.*, r.file_name, r.file_size, r.mime_type, r.uploaded_at AS receipt_uploaded_at
     FROM payments p
     LEFT JOIN payment_receipts r ON r.payment_id = p.id AND r.organization_id = p.organization_id
     WHERE p.organization_id = ?
     ORDER BY p.created_at DESC
     LIMIT ? OFFSET ?`
  ).all(orgId, limit, offset)).map(mapPayment);
}

async function getPaymentById(db, orgId, id) {
  const row = await db.prepare(
    `SELECT p.*, r.file_name, r.file_size, r.mime_type, r.uploaded_at AS receipt_uploaded_at
     FROM payments p
     LEFT JOIN payment_receipts r ON r.payment_id = p.id AND r.organization_id = p.organization_id
     WHERE p.id = ? AND p.organization_id = ?`
  ).get(id, orgId);
  return row ? mapPayment(row) : null;
}

function mapAppearance(row) {
  return {
    density: row?.density || 'comfortable',
    accentTheme: row?.accent_theme || 'emerald',
    sidebarDefaultCollapsed: Boolean(row?.sidebar_collapsed),
    showCurrencyCode: Boolean(row?.show_currency_code),
  };
}

async function countOrgRows(db, table, orgId) {
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE organization_id = ?`).get(orgId);
  return Number(row?.n || 0);
}

export async function workspaceBundle(db, user, session, options = {}) {
  const ctx = await orgContext(db, user, session);
  const orgId = ctx.raw.org.id;
  const page = parsePagination(options, { defaultLimit: 500, maxLimit: 1000 });
  const settings = await db.prepare('SELECT * FROM business_settings WHERE organization_id = ?').get(orgId);
  const allow = (feature) => !plansEnforced() || Boolean(ctx.entitlements?.[feature]);
  const [products, customers, suppliers, sales, purchases, expenses, payments, movements] = await Promise.all([
    allow('inventory') ? listProducts(db, orgId, page) : [],
    allow('customers') ? listCustomers(db, orgId, page) : [],
    allow('suppliers') ? listSuppliers(db, orgId, page) : [],
    allow('sales') ? listSales(db, orgId, page) : [],
    allow('purchases') ? listPurchases(db, orgId, page) : [],
    allow('expenses') ? listExpenses(db, orgId, page) : [],
    allow('payments') ? listPayments(db, orgId, page) : [],
    allow('inventory') ? listMovements(db, orgId, { limit: Math.min(page.limit, 100), offset: 0 }) : [],
  ]);
  const [productCount, customerCount, supplierCount, saleCount, purchaseCount, expenseCount, paymentCount] = await Promise.all([
    allow('inventory') ? countOrgRows(db, 'products', orgId) : 0,
    allow('customers') ? countOrgRows(db, 'customers', orgId) : 0,
    allow('suppliers') ? countOrgRows(db, 'suppliers', orgId) : 0,
    allow('sales') ? countOrgRows(db, 'sales', orgId) : 0,
    allow('purchases') ? countOrgRows(db, 'purchases', orgId) : 0,
    allow('expenses') ? countOrgRows(db, 'expenses', orgId) : 0,
    allow('payments') ? countOrgRows(db, 'payments', orgId) : 0,
  ]);
  return {
    ...publicView(ctx),
    products,
    customers,
    suppliers,
    sales,
    purchases,
    expenses,
    payments,
    movements,
    appearance: mapAppearance(settings),
    pagination: {
      limit: page.limit,
      offset: page.offset,
      totals: {
        products: productCount,
        customers: customerCount,
        suppliers: supplierCount,
        sales: saleCount,
        purchases: purchaseCount,
        expenses: expenseCount,
        payments: paymentCount,
      },
      hasMore: {
        products: page.offset + products.length < productCount,
        customers: page.offset + customers.length < customerCount,
        suppliers: page.offset + suppliers.length < supplierCount,
        sales: page.offset + sales.length < saleCount,
        purchases: page.offset + purchases.length < purchaseCount,
        expenses: page.offset + expenses.length < expenseCount,
        payments: page.offset + payments.length < paymentCount,
      },
    },
  };
}

export async function dashboardSummary(db, user, session, { date } = {}) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'reports');
  const orgId = ctx.raw.org.id;
  const today = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : nowIso().slice(0, 10);
  const [salesToday, productStats, customerStats, supplierStats, paymentCash, saleCash, purchaseCash] = await Promise.all([
    db.prepare(
      `SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS count
       FROM sales WHERE organization_id = ? AND date = ? AND status != 'Returned'`
    ).get(orgId, today),
    db.prepare(
      `SELECT COUNT(*) AS productCount,
              COALESCE(SUM(CASE WHEN stock <= min_stock THEN 1 ELSE 0 END), 0) AS lowStock
       FROM inventory WHERE organization_id = ?`
    ).get(orgId),
    db.prepare(
      `SELECT COALESCE(SUM(outstanding_balance), 0) AS receivables, COUNT(*) AS count
       FROM customers WHERE organization_id = ?`
    ).get(orgId),
    db.prepare(
      `SELECT COALESCE(SUM(outstanding_payable), 0) AS payables, COUNT(*) AS count
       FROM suppliers WHERE organization_id = ?`
    ).get(orgId),
    db.prepare(
      `SELECT COALESCE(SUM(CASE WHEN direction = 'received' AND status = 'Completed' THEN amount_received ELSE 0 END), 0) AS inflow,
              COALESCE(SUM(CASE WHEN direction = 'sent' AND status = 'Completed' THEN amount_paid ELSE 0 END), 0) AS outflow
       FROM payments WHERE organization_id = ?`
    ).get(orgId),
    db.prepare(
      `SELECT COALESCE(SUM(
         CASE
           WHEN status = 'Paid' THEN total
           WHEN status = 'Partial' THEN total - ROUND(total * 0.5)
           ELSE 0
         END
       ), 0) AS settled
       FROM sales
       WHERE organization_id = ? AND status != 'Returned' AND LOWER(COALESCE(payment_method, '')) NOT LIKE 'credit%'`
    ).get(orgId),
    db.prepare(
      `SELECT COALESCE(SUM(
         CASE
           WHEN payment_status = 'Paid' THEN total_cost
           WHEN payment_status = 'Partial' THEN total_cost - ROUND(total_cost * 0.5)
           ELSE 0
         END
       ), 0) AS settled
       FROM purchases
       WHERE organization_id = ? AND payment_status != 'Returned'`
    ).get(orgId),
  ]);
  const openingCash = Number(ctx.raw.org.cash_balance || 0);
  const cashBalance = openingCash
    + Number(paymentCash?.inflow || 0)
    - Number(paymentCash?.outflow || 0)
    + Number(saleCash?.settled || 0)
    - Number(purchaseCash?.settled || 0);
  return {
    today,
    currency: ctx.raw.org.currency || 'PKR',
    salesToday: Number(salesToday?.total || 0),
    salesTodayCount: Number(salesToday?.count || 0),
    productCount: Number(productStats?.productCount || 0),
    stockAlerts: Number(productStats?.lowStock || 0),
    customerReceivables: Number(customerStats?.receivables || 0),
    customerCount: Number(customerStats?.count || 0),
    supplierPayables: Number(supplierStats?.payables || 0),
    supplierCount: Number(supplierStats?.count || 0),
    cashBalance,
  };
}

export async function listProductsPage(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'inventory');
  const orgId = ctx.raw.org.id;
  const page = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  const search = str(query?.get?.('search') || '', 80);
  const where = search ? `WHERE p.organization_id = ? AND (LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ? OR LOWER(COALESCE(p.barcode, '')) LIKE ?)` : 'WHERE p.organization_id = ?';
  const pattern = `%${search.toLowerCase()}%`;
  const params = search ? [orgId, pattern, pattern, pattern] : [orgId];
  const [rows, totalRow] = await Promise.all([
    db.prepare(
      `SELECT p.*, i.stock, i.min_stock, i.sold_units
       FROM products p JOIN inventory i ON i.product_id = p.id
       ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
    ).all(...params, page.limit, page.offset),
    db.prepare(`SELECT COUNT(*) AS n FROM products p ${where}`).get(...params),
  ]);
  const total = Number(totalRow?.n || 0);
  return { items: rows.map(mapProduct), total, limit: page.limit, offset: page.offset, hasMore: page.offset + rows.length < total };
}

export async function listCustomersPage(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'customers');
  const orgId = ctx.raw.org.id;
  const page = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  const [items, total] = await Promise.all([listCustomers(db, orgId, page), countOrgRows(db, 'customers', orgId)]);
  return { items, total, limit: page.limit, offset: page.offset, hasMore: page.offset + items.length < total };
}

export async function listSuppliersPage(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'suppliers');
  const orgId = ctx.raw.org.id;
  const page = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  const [items, total] = await Promise.all([listSuppliers(db, orgId, page), countOrgRows(db, 'suppliers', orgId)]);
  return { items, total, limit: page.limit, offset: page.offset, hasMore: page.offset + items.length < total };
}

export async function listSalesPage(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'sales');
  const orgId = ctx.raw.org.id;
  const page = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  const from = /^\d{4}-\d{2}-\d{2}$/.test(query?.get?.('from') || '') ? query.get('from') : '';
  const to = /^\d{4}-\d{2}-\d{2}$/.test(query?.get?.('to') || '') ? query.get('to') : '';
  const clauses = ['organization_id = ?'];
  const params = [orgId];
  if (from) { clauses.push('date >= ?'); params.push(from); }
  if (to) { clauses.push('date <= ?'); params.push(to); }
  const where = clauses.join(' AND ');
  const [rows, totalRow] = await Promise.all([
    db.prepare(`SELECT * FROM sales WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...params, page.limit, page.offset),
    db.prepare(`SELECT COUNT(*) AS n FROM sales WHERE ${where}`).get(...params),
  ]);
  const total = Number(totalRow?.n || 0);
  return { items: rows.map(mapSale), total, limit: page.limit, offset: page.offset, hasMore: page.offset + rows.length < total };
}

export async function listPurchasesPage(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'purchases');
  const orgId = ctx.raw.org.id;
  const page = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  const [items, total] = await Promise.all([listPurchases(db, orgId, page), countOrgRows(db, 'purchases', orgId)]);
  return { items, total, limit: page.limit, offset: page.offset, hasMore: page.offset + items.length < total };
}

export async function listExpensesPage(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'expenses');
  const orgId = ctx.raw.org.id;
  const page = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  const [items, total] = await Promise.all([listExpenses(db, orgId, page), countOrgRows(db, 'expenses', orgId)]);
  return { items, total, limit: page.limit, offset: page.offset, hasMore: page.offset + items.length < total };
}

export async function listPaymentsPage(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'payments');
  const orgId = ctx.raw.org.id;
  const page = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  const direction = ['received', 'sent'].includes(query?.get?.('direction')) ? query.get('direction') : '';
  const where = direction ? 'WHERE p.organization_id = ? AND p.direction = ?' : 'WHERE p.organization_id = ?';
  const params = direction ? [orgId, direction] : [orgId];
  const [rows, totalRow] = await Promise.all([
    db.prepare(
      `SELECT p.*, r.file_name, r.file_size, r.mime_type, r.uploaded_at AS receipt_uploaded_at
       FROM payments p
       LEFT JOIN payment_receipts r ON r.payment_id = p.id AND r.organization_id = p.organization_id
       ${where}
       ORDER BY p.created_at DESC
       LIMIT ? OFFSET ?`
    ).all(...params, page.limit, page.offset),
    db.prepare(`SELECT COUNT(*) AS n FROM payments p ${where}`).get(...params),
  ]);
  const total = Number(totalRow?.n || 0);
  return { items: rows.map(mapPayment), total, limit: page.limit, offset: page.offset, hasMore: page.offset + rows.length < total };
}

export async function switchOrganization(db, user, session, organizationId) {
  const member = await db.prepare(
    'SELECT organization_id FROM organization_members WHERE user_id = ? AND organization_id = ?'
  ).get(user.id, organizationId);
  if (!member) throw new HttpError(404, 'Workspace not found.', 'NOT_FOUND');
  await db.prepare('UPDATE sessions SET active_organization_id = ? WHERE id = ?').run(organizationId, session.id);
  session.active_organization_id = organizationId;
  return await workspaceBundle(db, user, session);
}

async function takeIdempotency(db, orgId, key) {
  const clean = str(key, 80);
  if (!clean) return null;
  const row = await db.prepare(
    'SELECT status_code, response_json FROM idempotency_keys WHERE organization_id = ? AND idem_key = ?'
  ).get(orgId, clean);
  if (!row) return { key: clean };
  return { key: clean, replayed: true, body: parseJson(row.response_json, {}) };
}

async function storeIdempotency(db, orgId, prior, status, body) {
  if (!prior?.key || prior.replayed) return;
  await db.prepare(
    `INSERT INTO idempotency_keys (organization_id, idem_key, status_code, response_json, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(orgId, prior.key, status, JSON.stringify(body), nowIso());
}

async function recordMovement(db, orgId, productId, delta, reason) {
  await db.prepare(
    `INSERT INTO inventory_adjustments (id, organization_id, product_id, delta, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), orgId, productId, delta, reason, nowIso());
}

async function nextDocId(db, table, orgId, prefix) {
  const allowed = { sales: 'sales', purchases: 'purchases', expenses: 'expenses', payments: 'payments' };
  const safeTable = allowed[table];
  if (!safeTable) throw new HttpError(500, 'Unknown document table.', 'SERVER_ERROR');
  const year = new Date().getUTCFullYear();
  const orgCount = Number((await db.prepare(`SELECT COUNT(*) AS n FROM ${safeTable} WHERE organization_id = ?`).get(orgId)).n || 0);
  const sequence = 1001 + orgCount;
  const candidate = `${prefix}-${year}-${sequence}`;
  if (!(await db.prepare(`SELECT 1 AS ok FROM ${safeTable} WHERE id = ?`).get(candidate))) {
    return candidate;
  }
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${sequence}-${suffix}`;
}

function paymentMethodOr(value, allowed, fallback) {
  const method = str(value, 40);
  if (!method) return fallback;
  if (!allowed.includes(method)) throw new HttpError(400, 'Choose a supported payment method.', 'VALIDATION');
  return method;
}

function saleUnpaid(status, total) {
  const amount = Number(total) || 0;
  if (status === 'Paid') return 0;
  if (status === 'Partial') return Math.round(amount * 0.5);
  return amount;
}

function calcTotals(items, discountInput, taxRate) {
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
  const discount = Math.max(0, Number(discountInput) || 0);
  const taxable = Math.max(0, subtotal - discount);
  const taxAmount = Math.round((taxable * (Number(taxRate) || 0)) / 100);
  return { subtotal, discount, taxAmount, total: taxable + taxAmount };
}

export async function saveProduct(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'inventory');
  const orgId = ctx.raw.org.id;
  const name = str(input.name, 160);
  const sku = str(input.sku, 60);
  if (!name || !sku) throw new HttpError(400, 'Product name and SKU are required.', 'VALIDATION');
  const purchasePrice = Number(input.purchasePrice || 0);
  const sellingPrice = Number(input.sellingPrice || 0);
  const stock = Number(input.stock || 0);
  const minStock = Number(input.minStock || 0);
  if (![purchasePrice, sellingPrice, stock, minStock].every(Number.isFinite)) {
    throw new HttpError(400, 'Prices and stock must be numbers.', 'VALIDATION');
  }
  const ts = nowIso();
  if (input.id) {
    const owned = await db.prepare('SELECT id FROM products WHERE id = ? AND organization_id = ?').get(input.id, orgId);
    if (!owned) throw new HttpError(404, 'Product not found.', 'NOT_FOUND');
    await db.prepare(
      `UPDATE products SET name = ?, category = ?, sku = ?, barcode = ?, purchase_price = ?, selling_price = ?, unit = ?, updated_at = ?
       WHERE id = ? AND organization_id = ?`
    ).run(name, str(input.category, 80), sku, str(input.barcode, 60), purchasePrice, sellingPrice, str(input.unit, 40) || 'Piece', ts, input.id, orgId);
    await db.prepare(
      `UPDATE inventory SET stock = ?, min_stock = ?, updated_at = ? WHERE product_id = ? AND organization_id = ?`
    ).run(stock, minStock, ts, input.id, orgId);
  } else {
    if (plansEnforced()) {
      const count = (await db.prepare('SELECT COUNT(*) AS n FROM products WHERE organization_id = ?').get(orgId)).n;
      if (!isWithinLimit(count, ctx.limits.products)) {
        throw new HttpError(403, 'This plan has reached its product limit.', 'LIMIT_REACHED');
      }
    }
    const id = randomUUID();
    await db.prepare(
      `INSERT INTO products (
        id, organization_id, name, category, sku, barcode, purchase_price, selling_price, unit, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)`
    ).run(id, orgId, name, str(input.category, 80), sku, str(input.barcode, 60), purchasePrice, sellingPrice, str(input.unit, 40) || 'Piece', ts, ts);
    await db.prepare(
      `INSERT INTO inventory (id, organization_id, product_id, stock, min_stock, sold_units, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?)`
    ).run(randomUUID(), orgId, id, stock, minStock, ts);
  }
  return { products: await listProducts(db, orgId) };
}

export async function createCustomer(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'customers');
  const name = str(input.name, 160);
  if (!name) throw new HttpError(400, 'Customer name is required.', 'VALIDATION');
  const id = randomUUID();
  const today = nowIso().slice(0, 10);
  await db.prepare(
    `INSERT INTO customers (
      id, organization_id, name, contact_name, phone, email, city, address, credit_limit, segment, notes, last_order_date, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    ctx.raw.org.id,
    name,
    str(input.contactName, 120),
    str(input.phone, 40),
    str(input.email, 160),
    str(input.city, 80),
    str(input.address, 240),
    Number(input.creditLimit || 0) || 0,
    str(input.segment, 40),
    str(input.notes, 500),
    today,
    nowIso()
  );
  return { customer: mapCustomer(await db.prepare('SELECT * FROM customers WHERE id = ? AND organization_id = ?').get(id, ctx.raw.org.id)) };
}

export async function createSupplier(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'suppliers');
  const name = str(input.name, 160);
  if (!name) throw new HttpError(400, 'Supplier name is required.', 'VALIDATION');
  const id = randomUUID();
  await db.prepare(
    `INSERT INTO suppliers (
      id, organization_id, name, contact_person, phone, email, city, category, lead_time_days, payment_terms, last_purchase_date, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    ctx.raw.org.id,
    name,
    str(input.contactPerson, 120),
    str(input.phone, 40),
    str(input.email, 160),
    str(input.city, 80),
    str(input.category, 80),
    Number(input.leadTimeDays || 0) || 0,
    str(input.paymentTerms, 40),
    nowIso().slice(0, 10),
    nowIso()
  );
  return { supplier: mapSupplier(await db.prepare('SELECT * FROM suppliers WHERE id = ? AND organization_id = ?').get(id, ctx.raw.org.id)) };
}

export async function createSale(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'sales');
  if (input.channel === 'pos') assertFeature(ctx, 'pos');
  const lines = Array.isArray(input.items) ? input.items : [];
  if (!lines.length) throw new HttpError(400, 'Add at least one product.', 'VALIDATION');
  const orgId = ctx.raw.org.id;
  return await withTransaction(db, async () => {
    const prior = await takeIdempotency(db, orgId, input.idempotencyKey);
    if (prior?.replayed) return prior.body;
    const resolved = [];
    for (const line of lines) {
      const product = await db.prepare('SELECT * FROM products WHERE id = ? AND organization_id = ?').get(line.productId, orgId);
      if (!product) throw new HttpError(400, 'A product on this sale is not in your workspace.', 'NOT_FOUND');
      const qty = Math.floor(Number(line.qty));
      if (!Number.isFinite(qty) || qty < 1) throw new HttpError(400, 'Enter a quantity of at least 1.', 'VALIDATION');
      const stock = await db.prepare('SELECT stock FROM inventory WHERE product_id = ? AND organization_id = ?').get(product.id, orgId);
      const onHand = Number(stock?.stock || 0);
      if (onHand < qty) {
        throw new HttpError(400, `${product.name} has ${onHand} in stock.`, 'INSUFFICIENT_STOCK');
      }
      let unitPrice = Number(product.selling_price || 0);
      if (line.unitPrice != null && line.unitPrice !== '') {
        const asked = Number(line.unitPrice);
        if (!Number.isFinite(asked) || asked < 0 || asked > 100000000) {
          throw new HttpError(400, 'Enter a valid selling price.', 'VALIDATION');
        }
        unitPrice = asked;
      }
      resolved.push({
        productId: product.id,
        name: product.name,
        qty,
        unitPrice,
      });
    }
    let customer = null;
    let customerName = str(input.customerName, 160) || 'Walk-in Customer';
    if (input.customerId) {
      customer = await db.prepare('SELECT * FROM customers WHERE id = ? AND organization_id = ?').get(input.customerId, orgId);
      if (!customer) throw new HttpError(400, 'Customer is not in your workspace.', 'NOT_FOUND');
      customerName = customer.name;
    }
    const totals = calcTotals(resolved, input.discount, ctx.raw.org.tax_rate);
    const status = ['Paid', 'Partial', 'Pending'].includes(input.status) ? input.status : 'Pending';
    const id = await nextDocId(db, 'sales', orgId, 'INV');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : nowIso().slice(0, 10);
    await db.prepare(
      `INSERT INTO sales (
        id, organization_id, date, customer_id, customer_name, items_json, discount, tax_rate,
        payment_method, status, subtotal, tax_amount, total, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      orgId,
      date,
      customer?.id || null,
      customerName,
      JSON.stringify(resolved),
      totals.discount,
      Number(ctx.raw.org.tax_rate || 0),
      paymentMethodOr(input.paymentMethod, SALE_PAYMENT_METHODS, 'Cash'),
      status,
      totals.subtotal,
      totals.taxAmount,
      totals.total,
      nowIso()
    );
    for (const line of resolved) {
      await db.prepare(
        `UPDATE inventory SET stock = stock - ?, sold_units = sold_units + ?, updated_at = ?
         WHERE product_id = ? AND organization_id = ?`
      ).run(line.qty, line.qty, nowIso(), line.productId, orgId);
      await recordMovement(db, orgId, line.productId, -line.qty, `Sale ${id}`);
    }
    if (customer) {
      const unpaid = status === 'Paid' ? 0 : status === 'Partial' ? Math.round(totals.total * 0.5) : totals.total;
      await db.prepare(
        `UPDATE customers SET total_purchases = total_purchases + ?, outstanding_balance = outstanding_balance + ?,
          orders_count = orders_count + 1, last_order_date = ? WHERE id = ? AND organization_id = ?`
      ).run(totals.total, unpaid, date, customer.id, orgId);
    }
    const result = {
      sale: mapSale(await db.prepare('SELECT * FROM sales WHERE id = ? AND organization_id = ?').get(id, orgId)),
      products: await listProducts(db, orgId),
      customers: await listCustomers(db, orgId),
      movements: await listMovements(db, orgId),
    };
    await storeIdempotency(db, orgId, prior, 201, result);
    return result;
  });
}

export async function updateSaleStatus(db, user, session, saleId, status) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'sales');
  if (!['Paid', 'Partial', 'Pending'].includes(status)) {
    throw new HttpError(400, 'Unknown sale status.', 'VALIDATION');
  }
  const orgId = ctx.raw.org.id;
  return await withTransaction(db, async () => {
    const sale = await db.prepare('SELECT * FROM sales WHERE id = ? AND organization_id = ?').get(saleId, orgId);
    if (!sale) throw new HttpError(404, 'Sale not found.', 'NOT_FOUND');
    if (sale.status === 'Returned') throw new HttpError(409, 'This invoice was returned.', 'ALREADY_RETURNED');
    const delta = saleUnpaid(status, sale.total) - saleUnpaid(sale.status, sale.total);
    await db.prepare('UPDATE sales SET status = ? WHERE id = ? AND organization_id = ?').run(status, saleId, orgId);
    if (sale.customer_id && delta !== 0) {
      await db.prepare(
        `UPDATE customers SET outstanding_balance = MAX(0, outstanding_balance + ?) WHERE id = ? AND organization_id = ?`
      ).run(delta, sale.customer_id, orgId);
    }
    return {
      sale: mapSale(await db.prepare('SELECT * FROM sales WHERE id = ? AND organization_id = ?').get(saleId, orgId)),
      customers: await listCustomers(db, orgId),
    };
  });
}

export async function createPurchase(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'purchases');
  const lines = Array.isArray(input.items) ? input.items : [];
  if (!lines.length) throw new HttpError(400, 'Add at least one product.', 'VALIDATION');
  const orgId = ctx.raw.org.id;
  const receiveNow = input.receiveLater !== true;
  return await withTransaction(db, async () => {
    const prior = await takeIdempotency(db, orgId, input.idempotencyKey);
    if (prior?.replayed) return prior.body;
    const resolved = [];
    for (const line of lines) {
      const product = await db.prepare('SELECT * FROM products WHERE id = ? AND organization_id = ?').get(line.productId, orgId);
      if (!product) throw new HttpError(400, 'A product on this purchase is not in your workspace.', 'NOT_FOUND');
      const qty = Math.floor(Number(line.qty));
      if (!Number.isFinite(qty) || qty < 1) throw new HttpError(400, 'Enter a quantity of at least 1.', 'VALIDATION');
      const unitCost = Number(line.unitCost ?? product.purchase_price);
      if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 100000000) {
        throw new HttpError(400, 'Enter a valid purchase cost.', 'VALIDATION');
      }
      resolved.push({ productId: product.id, name: product.name, qty, unitCost });
    }
    let supplier = null;
    let supplierName = str(input.supplierName, 160) || 'Supplier';
    if (input.supplierId) {
      supplier = await db.prepare('SELECT * FROM suppliers WHERE id = ? AND organization_id = ?').get(input.supplierId, orgId);
      if (!supplier) throw new HttpError(400, 'Supplier is not in your workspace.', 'NOT_FOUND');
      supplierName = supplier.name;
    }
    const charges = Math.max(0, Number(input.charges) || 0);
    if (charges > 100000000) throw new HttpError(400, 'Enter a valid extra charge.', 'VALIDATION');
    const goodsCost = resolved.reduce((sum, line) => sum + line.qty * line.unitCost, 0);
    const totalCost = goodsCost + charges;
    const paymentStatus = ['Paid', 'Partial', 'Pending', 'Unpaid'].includes(input.paymentStatus) ? input.paymentStatus : 'Pending';
    const id = await nextDocId(db, 'purchases', orgId, 'PO');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : nowIso().slice(0, 10);
    const note = [str(input.notes, 420), charges > 0 ? `Extra charges ${charges}` : ''].filter(Boolean).join('. ');
    await db.prepare(
      `INSERT INTO purchases (
        id, organization_id, date, supplier_id, supplier_name, items_json, total_cost, payment_status, notes, stock_received, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, orgId, date, supplier?.id || null, supplierName, JSON.stringify(resolved), totalCost, paymentStatus, note, receiveNow ? 1 : 0, nowIso());
    for (const line of resolved) {
      if (receiveNow) {
        await db.prepare(
          `UPDATE inventory SET stock = stock + ?, updated_at = ? WHERE product_id = ? AND organization_id = ?`
        ).run(line.qty, nowIso(), line.productId, orgId);
        await recordMovement(db, orgId, line.productId, line.qty, `Purchase ${id} received`);
      }
      await db.prepare('UPDATE products SET purchase_price = ?, updated_at = ? WHERE id = ? AND organization_id = ?').run(
        line.unitCost,
        nowIso(),
        line.productId,
        orgId
      );
    }
    if (supplier) {
      const payable = paymentStatus === 'Paid' ? 0 : paymentStatus === 'Partial' ? Math.round(totalCost * 0.5) : totalCost;
      await db.prepare(
        `UPDATE suppliers SET total_supplied = total_supplied + ?, outstanding_payable = outstanding_payable + ?, last_purchase_date = ?
         WHERE id = ? AND organization_id = ?`
      ).run(totalCost, payable, date, supplier.id, orgId);
    }
    const result = {
      purchase: mapPurchase(await db.prepare('SELECT * FROM purchases WHERE id = ? AND organization_id = ?').get(id, orgId)),
      products: await listProducts(db, orgId),
      suppliers: await listSuppliers(db, orgId),
      movements: await listMovements(db, orgId),
    };
    await storeIdempotency(db, orgId, prior, 201, result);
    return result;
  });
}

async function existingReturn(db, orgId, kind, sourceId) {
  return await db.prepare(
    'SELECT * FROM document_returns WHERE organization_id = ? AND kind = ? AND source_id = ?'
  ).get(orgId, kind, sourceId);
}

export async function returnSale(db, user, session, saleId, input = {}) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'sales');
  const orgId = ctx.raw.org.id;
  return await withTransaction(db, async () => {
    const sale = await db.prepare('SELECT * FROM sales WHERE id = ? AND organization_id = ?').get(saleId, orgId);
    if (!sale) throw new HttpError(404, 'Sale not found.', 'NOT_FOUND');
    if (await existingReturn(db, orgId, 'sale', saleId) || sale.status === 'Returned') {
      return {
        sale: mapSale(await db.prepare('SELECT * FROM sales WHERE id = ? AND organization_id = ?').get(saleId, orgId)),
        products: await listProducts(db, orgId),
        customers: await listCustomers(db, orgId),
        movements: await listMovements(db, orgId),
        alreadyReturned: true,
      };
    }
    const items = parseJson(sale.items_json, []);
    for (const line of items) {
      await db.prepare(
        `UPDATE inventory SET stock = stock + ?, sold_units = MAX(0, sold_units - ?), updated_at = ?
         WHERE product_id = ? AND organization_id = ?`
      ).run(line.qty, line.qty, nowIso(), line.productId, orgId);
      await recordMovement(db, orgId, line.productId, line.qty, `Return ${saleId}`);
    }
    if (sale.customer_id) {
      await db.prepare(
        `UPDATE customers SET outstanding_balance = MAX(0, outstanding_balance - ?) WHERE id = ? AND organization_id = ?`
      ).run(saleUnpaid(sale.status, sale.total), sale.customer_id, orgId);
    }
    await db.prepare('UPDATE sales SET status = ? WHERE id = ? AND organization_id = ?').run('Returned', saleId, orgId);
    await db.prepare(
      `INSERT INTO document_returns (id, organization_id, kind, source_id, items_json, amount, reason, created_at)
       VALUES (?, ?, 'sale', ?, ?, ?, ?, ?)`
    ).run(randomUUID(), orgId, saleId, sale.items_json, sale.total, str(input.reason, 200), nowIso());
    return {
      sale: mapSale(await db.prepare('SELECT * FROM sales WHERE id = ? AND organization_id = ?').get(saleId, orgId)),
      products: await listProducts(db, orgId),
      customers: await listCustomers(db, orgId),
      movements: await listMovements(db, orgId),
    };
  });
}

export async function receivePurchase(db, user, session, purchaseId) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'purchases');
  const orgId = ctx.raw.org.id;
  return await withTransaction(db, async () => {
    const purchase = await db.prepare('SELECT * FROM purchases WHERE id = ? AND organization_id = ?').get(purchaseId, orgId);
    if (!purchase) throw new HttpError(404, 'Purchase not found.', 'NOT_FOUND');
    if (Number(purchase.stock_received) === 1 || purchase.payment_status === 'Returned') {
      return {
        purchase: mapPurchase(purchase),
        products: await listProducts(db, orgId),
        movements: await listMovements(db, orgId),
        alreadyReceived: Number(purchase.stock_received) === 1,
      };
    }
    const items = parseJson(purchase.items_json, []);
    for (const line of items) {
      await db.prepare(
        `UPDATE inventory SET stock = stock + ?, updated_at = ? WHERE product_id = ? AND organization_id = ?`
      ).run(line.qty, nowIso(), line.productId, orgId);
      await recordMovement(db, orgId, line.productId, line.qty, `Purchase ${purchaseId} received`);
    }
    await db.prepare('UPDATE purchases SET stock_received = 1 WHERE id = ? AND organization_id = ?').run(purchaseId, orgId);
    return {
      purchase: mapPurchase(await db.prepare('SELECT * FROM purchases WHERE id = ? AND organization_id = ?').get(purchaseId, orgId)),
      products: await listProducts(db, orgId),
      suppliers: await listSuppliers(db, orgId),
      movements: await listMovements(db, orgId),
    };
  });
}

export async function returnPurchase(db, user, session, purchaseId, input = {}) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'purchases');
  const orgId = ctx.raw.org.id;
  return await withTransaction(db, async () => {
    const purchase = await db.prepare('SELECT * FROM purchases WHERE id = ? AND organization_id = ?').get(purchaseId, orgId);
    if (!purchase) throw new HttpError(404, 'Purchase not found.', 'NOT_FOUND');
    if (await existingReturn(db, orgId, 'purchase', purchaseId) || purchase.payment_status === 'Returned') {
      return {
        purchase: mapPurchase(purchase),
        products: await listProducts(db, orgId),
        suppliers: await listSuppliers(db, orgId),
        movements: await listMovements(db, orgId),
        alreadyReturned: true,
      };
    }
    const items = parseJson(purchase.items_json, []);
    if (Number(purchase.stock_received) === 1) {
      for (const line of items) {
        const inventory = await db.prepare('SELECT stock FROM inventory WHERE product_id = ? AND organization_id = ?').get(line.productId, orgId);
        if (Number(inventory?.stock || 0) < line.qty) {
          throw new HttpError(400, `${line.name} no longer has the received quantity.`, 'INSUFFICIENT_STOCK');
        }
      }
      for (const line of items) {
        await db.prepare(
          `UPDATE inventory SET stock = stock - ?, updated_at = ? WHERE product_id = ? AND organization_id = ?`
        ).run(line.qty, nowIso(), line.productId, orgId);
        await recordMovement(db, orgId, line.productId, -line.qty, `Purchase return ${purchaseId}`);
      }
    }
    if (purchase.supplier_id) {
      const payable = purchase.payment_status === 'Paid' ? 0 : purchase.payment_status === 'Partial' ? Math.round(purchase.total_cost * 0.5) : purchase.total_cost;
      await db.prepare(
        `UPDATE suppliers SET outstanding_payable = MAX(0, outstanding_payable - ?) WHERE id = ? AND organization_id = ?`
      ).run(payable, purchase.supplier_id, orgId);
    }
    await db.prepare('UPDATE purchases SET payment_status = ? WHERE id = ? AND organization_id = ?').run('Returned', purchaseId, orgId);
    await db.prepare(
      `INSERT INTO document_returns (id, organization_id, kind, source_id, items_json, amount, reason, created_at)
       VALUES (?, ?, 'purchase', ?, ?, ?, ?, ?)`
    ).run(randomUUID(), orgId, purchaseId, purchase.items_json, purchase.total_cost, str(input.reason, 200), nowIso());
    return {
      purchase: mapPurchase(await db.prepare('SELECT * FROM purchases WHERE id = ? AND organization_id = ?').get(purchaseId, orgId)),
      products: await listProducts(db, orgId),
      suppliers: await listSuppliers(db, orgId),
      movements: await listMovements(db, orgId),
    };
  });
}

export async function createExpense(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'expenses');
  const title = str(input.title, 160);
  const amount = Number(input.amount);
  if (!title || !Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, 'Expense title and amount are required.', 'VALIDATION');
  }
  const orgId = ctx.raw.org.id;
  const id = await nextDocId(db, 'expenses', orgId, 'EXP');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : nowIso().slice(0, 10);
  await db.prepare(
    `INSERT INTO expenses (id, organization_id, date, category, title, vendor, payment_method, amount, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Approved', ?)`
  ).run(id, orgId, date, str(input.category, 80), title, str(input.vendor, 120), str(input.paymentMethod, 40), amount, nowIso());
  return { expense: mapExpense(await db.prepare('SELECT * FROM expenses WHERE id = ? AND organization_id = ?').get(id, orgId)) };
}

async function applyPaymentBalance(db, orgId, payment) {
  if (payment.status !== 'Completed' || !payment.party_id) return;
  if (payment.direction === 'received' && payment.party_type === 'customer') {
    await db.prepare(
      `UPDATE customers SET outstanding_balance = MAX(0, outstanding_balance - ?) WHERE id = ? AND organization_id = ?`
    ).run(payment.transaction_amount, payment.party_id, orgId);
  }
  if (payment.direction === 'sent' && payment.party_type === 'supplier') {
    await db.prepare(
      `UPDATE suppliers SET outstanding_payable = MAX(0, outstanding_payable - ?) WHERE id = ? AND organization_id = ?`
    ).run(payment.transaction_amount, payment.party_id, orgId);
  }
}

export async function createBusinessPayment(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'payments');
  const amount = Number(input.transactionAmount);
  if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Enter a payment amount greater than 0.', 'VALIDATION');
  const direction = input.direction === 'sent' ? 'sent' : 'received';
  const status = ['Completed', 'Pending', 'Failed'].includes(input.status) ? input.status : 'Pending';
  assertNoCardData([input.channelDetails, input.notes, input.referenceId]);
  const orgId = ctx.raw.org.id;
  if (input.partyId) {
    const table = input.partyType === 'supplier' ? 'suppliers' : 'customers';
    if (!['customers', 'suppliers'].includes(table)) throw new HttpError(400, 'Unknown party.', 'VALIDATION');
    const party = await db.prepare(`SELECT id FROM ${table} WHERE id = ? AND organization_id = ?`).get(input.partyId, orgId);
    if (!party) throw new HttpError(400, 'That account is not in your workspace.', 'NOT_FOUND');
  }
  const id = await nextDocId(db, 'payments', orgId, direction === 'received' ? 'TXN-RCV' : 'TXN-SNT');
  const completed = status === 'Completed';
  const row = {
    id,
    direction,
    party_type: str(input.partyType, 20),
    party_id: input.partyId || null,
    party_name: str(input.partyName, 160),
    transaction_amount: amount,
    status,
  };
  await db.prepare(
    `INSERT INTO payments (
      id, organization_id, direction, party_type, party_id, party_name, party_contact, linked_doc_id,
      transaction_amount, amount_received, amount_paid, payment_method, channel_details, reference_id,
      date, time, status, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    orgId,
    direction,
    row.party_type,
    row.party_id,
    row.party_name || (direction === 'received' ? 'Customer' : 'Supplier'),
    str(input.partyContact, 80),
    str(input.linkedDocId, 40),
    amount,
    direction === 'received' && completed ? amount : 0,
    direction === 'sent' && completed ? amount : 0,
    paymentMethodOr(input.paymentMethod, PAYMENT_METHODS, 'Cash'),
    str(input.channelDetails, 160),
    str(input.referenceId, 80),
    /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : nowIso().slice(0, 10),
    str(input.time, 8),
    status,
    str(input.notes, 500),
    nowIso()
  );
  // A receipt is evidence attached to the row. It does not change status or mark the payment verified.
  if (input.receipt && input.receipt.name) {
    await db.prepare(
      `INSERT INTO payment_receipts (id, organization_id, payment_id, file_name, file_size, mime_type, uploaded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomUUID(),
      orgId,
      id,
      str(input.receipt.name, 180),
      Number(input.receipt.size) || 0,
      str(input.receipt.type, 80),
      str(input.receipt.uploadedAt, 40) || nowIso()
    );
  }
  await applyPaymentBalance(db, orgId, { ...row, party_id: row.party_id });
  return {
    payment: await getPaymentById(db, orgId, id),
    customers: await listCustomers(db, orgId),
    suppliers: await listSuppliers(db, orgId),
  };
}

export async function updatePaymentStatus(db, user, session, paymentId, status) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'payments');
  if (!['Completed', 'Pending', 'Failed'].includes(status)) {
    throw new HttpError(400, 'Unknown payment status.', 'VALIDATION');
  }
  const orgId = ctx.raw.org.id;
  const current = await db.prepare('SELECT * FROM payments WHERE id = ? AND organization_id = ?').get(paymentId, orgId);
  if (!current) throw new HttpError(404, 'Payment not found.', 'NOT_FOUND');
  if (current.status === status) return { payment: await getPaymentById(db, orgId, paymentId) };
  const completed = status === 'Completed';
  await db.prepare(
    `UPDATE payments SET status = ?, amount_received = ?, amount_paid = ? WHERE id = ? AND organization_id = ?`
  ).run(
    status,
    current.direction === 'received' && completed ? current.transaction_amount : 0,
    current.direction === 'sent' && completed ? current.transaction_amount : 0,
    paymentId,
    orgId
  );
  if (current.status !== 'Completed' && completed) {
    await applyPaymentBalance(db, orgId, { ...current, status: 'Completed' });
  }
  return {
    payment: await getPaymentById(db, orgId, paymentId),
    customers: await listCustomers(db, orgId),
    suppliers: await listSuppliers(db, orgId),
  };
}

export async function updateBusinessSettings(db, user, session, input) {
  const ctx = await orgContext(db, user, session, { allowBlocked: false });
  if (ctx.raw.membership.role === 'viewer') {
    throw new HttpError(403, 'Your role cannot edit settings.', 'READ_ONLY');
  }
  const orgId = ctx.raw.org.id;
  const ts = nowIso();
  if (input.business && typeof input.business === 'object') {
    const business = input.business;
    const currency = CURRENCIES.has(business.currency) ? business.currency : ctx.raw.org.currency;
    const year = YEARS.has(business.fiscalYearStart) ? business.fiscalYearStart : ctx.raw.org.financial_year;
    const language = LANGUAGES.has(business.language) ? business.language : ctx.raw.org.language;
    const taxRate = Number(business.taxRate);
    await db.prepare(
      `UPDATE organizations SET
        name = ?, business_type = ?, location = ?, currency = ?, tax_rate = ?, tax_id = ?, phone = ?, email = ?,
        address = ?, financial_year = ?, language = ?, country = ?, cash_balance = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      str(business.name, 120) || ctx.raw.org.name,
      str(business.type, 80),
      str(business.location, 120),
      currency,
      Number.isFinite(taxRate) ? Math.min(50, Math.max(0, taxRate)) : Number(ctx.raw.org.tax_rate || 0),
      str(business.taxId, 40),
      str(business.phone, 40),
      str(business.email, 160),
      str(business.address, 240),
      year || 'January',
      language || 'en',
      str(business.country, 80) || ctx.raw.org.country,
      Number(business.cashBalance || 0) || 0,
      ts,
      orgId
    );
  }
  if (input.appearance && typeof input.appearance === 'object') {
    const appearance = input.appearance;
    await db.prepare(
      `UPDATE business_settings SET density = ?, accent_theme = ?, sidebar_collapsed = ?, show_currency_code = ?, updated_at = ?
       WHERE organization_id = ?`
    ).run(
      appearance.density === 'compact' ? 'compact' : 'comfortable',
      'emerald',
      appearance.sidebarDefaultCollapsed ? 1 : 0,
      appearance.showCurrencyCode ? 1 : 0,
      ts,
      orgId
    );
  }
  if (Array.isArray(input.locations)) {
    if (plansEnforced() && !ctx.entitlements.multiLocation && input.locations.length > 1) {
      throw new HttpError(403, 'Multiple locations are included on the Business plan.', 'FEATURE_NOT_IN_PLAN');
    }
    const maxLocations = plansEnforced() && ctx.limits.locations != null ? Number(ctx.limits.locations) : input.locations.length;
    const locations = input.locations.slice(0, maxLocations).map((location) => ({
      name: str(location.name, 80),
      address: str(location.address, 180),
    })).filter((location) => location.name);
    await db.prepare('UPDATE business_settings SET locations_json = ?, updated_at = ? WHERE organization_id = ?').run(
      JSON.stringify(locations),
      ts,
      orgId
    );
  }
  const org = await db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId);
  const settings = await db.prepare('SELECT * FROM business_settings WHERE organization_id = ?').get(orgId);
  return { business: toBusiness(org), appearance: mapAppearance(settings), locations: parseJson(settings.locations_json, []) };
}

export async function inviteMember(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'staff');
  if (ctx.raw.membership.role !== 'owner' && ctx.raw.membership.role !== 'admin') {
    throw new HttpError(403, 'Only an owner or admin can add staff.', 'FORBIDDEN');
  }
  const email = normalizeEmail(input.email);
  const role = ['admin', 'staff', 'viewer'].includes(input.role) ? input.role : '';
  if (!email || !role) throw new HttpError(400, 'A verified email and role are required.', 'VALIDATION');
  if (plansEnforced()) {
    const count = (await db.prepare('SELECT COUNT(*) AS n FROM organization_members WHERE organization_id = ?').get(ctx.raw.org.id)).n;
    if (!isWithinLimit(count, ctx.limits.members)) {
      throw new HttpError(403, 'This plan has reached its user limit.', 'LIMIT_REACHED');
    }
  }
  const memberUser = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!memberUser?.email_verified_at) {
    throw new HttpError(404, 'That person needs a verified DukaanOS account before they can join.', 'USER_NOT_FOUND');
  }
  const existing = await db.prepare(
    'SELECT id FROM organization_members WHERE organization_id = ? AND user_id = ?'
  ).get(ctx.raw.org.id, memberUser.id);
  if (existing) throw new HttpError(409, 'That person is already in this workspace.', 'ALREADY_MEMBER');
  await db.prepare(
    `INSERT INTO organization_members (id, organization_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(randomUUID(), ctx.raw.org.id, memberUser.id, role, nowIso());
  await recordAudit(db, ctx.raw.org.id, user.id, 'staff.invited', memberUser.id, role);
  return { ok: true };
}

export async function saveContact(db, input) {
  const name = str(input.name, 120);
  const email = normalizeEmail(input.email);
  const message = str(input.message, 4000);
  if (!name || !email || message.length < 10) {
    throw new HttpError(400, 'Name, a valid email, and a message of at least 10 characters are required.', 'VALIDATION');
  }
  await db.prepare(
    `INSERT INTO contact_messages (id, name, email, company, message, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), name, email, str(input.company, 120), message, nowIso());
  return { ok: true };
}

async function assertAdmin(db, user) {
  await syncAdmin(db, user);
  if (!user.is_platform_admin) throw new HttpError(403, 'Platform admin access is required.', 'FORBIDDEN');
}

export async function adminOverview(db, user) {
  await assertAdmin(db, user);
  const users = (await db.prepare('SELECT COUNT(*) AS n FROM users').get()).n;
  const organizations = (await db.prepare('SELECT COUNT(*) AS n FROM organizations').get()).n;
  const active = (await db.prepare(`SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'active'`).get()).n;
  const trialing = (await db.prepare(`SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'trialing'`).get()).n;
  const expired = (await db.prepare(`SELECT COUNT(*) AS n FROM subscriptions WHERE status IN ('expired', 'cancelled', 'past_due')`).get()).n;
  const mrrCents = (await db.prepare(
    `SELECT COALESCE(SUM(p.price_cents), 0) AS cents
     FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.status = 'active'`
  ).get()).cents;
  const distribution = await db.prepare(
    `SELECT plan_id AS planId, COUNT(*) AS count FROM subscriptions GROUP BY plan_id`
  ).all();
  const recentUsers = await db.prepare(
    `SELECT id, full_name AS fullName, email, email_verified_at AS emailVerifiedAt, created_at AS createdAt
     FROM users ORDER BY created_at DESC LIMIT 8`
  ).all();
  const recentEvents = await db.prepare(
    `SELECT id, organization_id AS organizationId, event_type AS eventType, created_at AS createdAt
     FROM subscription_events ORDER BY created_at DESC LIMIT 12`
  ).all();
  return {
    users,
    organizations,
    activeSubscriptions: active,
    freeTrialUsers: trialing,
    inactiveSubscriptions: expired,
    monthlyRecurringRevenue: mrrCents / 100,
    distribution,
    recentUsers,
    recentEvents,
  };
}

export async function adminOrganizations(db, user, query) {
  await assertAdmin(db, user);
  const { limit, offset } = parsePagination(query, { defaultLimit: 200, maxLimit: 500 });
  return await db.prepare(
    `SELECT o.id, o.name, o.country, o.status, o.created_at AS createdAt, u.email AS ownerEmail,
            s.status AS subscriptionStatus, s.plan_id AS planId
     FROM organizations o
     JOIN users u ON u.id = o.owner_user_id
     LEFT JOIN subscriptions s ON s.organization_id = o.id
     ORDER BY o.created_at DESC LIMIT ? OFFSET ?`
  ).all(limit, offset);
}

export async function adminUsers(db, user, query) {
  await assertAdmin(db, user);
  const { limit, offset } = parsePagination(query, { defaultLimit: 200, maxLimit: 500 });
  return await db.prepare(
    `SELECT id, full_name AS fullName, email, email_verified_at AS emailVerifiedAt,
            is_platform_admin AS isPlatformAdmin, created_at AS createdAt
     FROM users ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).all(limit, offset);
}

export async function adminEvents(db, user, query) {
  await assertAdmin(db, user);
  const { limit, offset } = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  return await db.prepare(
    `SELECT id, organization_id AS organizationId, subscription_id AS subscriptionId,
            event_type AS eventType, created_at AS createdAt
     FROM subscription_events ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).all(limit, offset);
}

export async function setOrganizationSuspended(db, user, organizationId, suspended) {
  await assertAdmin(db, user);
  const org = await db.prepare('SELECT id FROM organizations WHERE id = ?').get(organizationId);
  if (!org) throw new HttpError(404, 'Organization not found.', 'NOT_FOUND');
  await db.prepare('UPDATE organizations SET status = ?, updated_at = ? WHERE id = ?').run(
    suspended ? 'suspended' : 'active',
    nowIso(),
    organizationId
  );
  await recordEvent(db, organizationId, null, suspended ? 'org_suspended' : 'org_unsuspended', { by: user.id });
  return { ok: true, status: suspended ? 'suspended' : 'active' };
}

export async function adminUpdatePlan(db, user, planId, input) {
  await assertAdmin(db, user);
  const current = await readPlan(db, planId);
  if (!current) throw new HttpError(404, 'Plan not found.', 'PLAN_NOT_FOUND');
  const priceUsd = input.priceUsd == null ? current.priceUsd : Number(input.priceUsd);
  if (!Number.isFinite(priceUsd) || priceUsd < 0 || priceUsd > 100000) {
    throw new HttpError(400, 'Enter a valid monthly price.', 'VALIDATION');
  }
  if (planId === 'trial' && priceUsd !== 0) {
    throw new HttpError(400, 'The trial plan stays at $0.', 'VALIDATION');
  }
  const features = input.features && typeof input.features === 'object' ? input.features : current.features;
  const limits = input.limits && typeof input.limits === 'object' ? input.limits : current.limits;
  await db.prepare(
    `UPDATE subscription_plans SET price_cents = ?, features_json = ?, limits_json = ?, active = ? WHERE id = ?`
  ).run(Math.round(priceUsd * 100), JSON.stringify(features), JSON.stringify(limits), input.active === false ? 0 : 1, planId);
  return await readPlan(db, planId);
}

export async function stockMovements(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'inventory');
  const page = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  return { movements: await listMovements(db, ctx.raw.org.id, page), limit: page.limit, offset: page.offset };
}

export async function adjustInventory(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'inventory');
  const delta = Number(input.delta);
  const reason = str(input.reason, 200);
  if (!Number.isFinite(delta) || delta === 0) throw new HttpError(400, 'Enter a stock change other than zero.', 'VALIDATION');
  if (!reason) throw new HttpError(400, 'Say why the stock changed.', 'VALIDATION');
  const orgId = ctx.raw.org.id;
  return await withTransaction(db, async () => {
    const product = await db.prepare('SELECT id, name FROM products WHERE id = ? AND organization_id = ?').get(input.productId, orgId);
    if (!product) throw new HttpError(404, 'Product not found.', 'NOT_FOUND');
    const inventory = await db.prepare('SELECT stock FROM inventory WHERE product_id = ? AND organization_id = ?').get(product.id, orgId);
    const next = Number(inventory?.stock || 0) + delta;
    if (next < 0) throw new HttpError(400, `${product.name} would go below zero.`, 'INSUFFICIENT_STOCK');
    const ts = nowIso();
    await db.prepare('UPDATE inventory SET stock = ?, updated_at = ? WHERE product_id = ? AND organization_id = ?').run(next, ts, product.id, orgId);
    await db.prepare(
      `INSERT INTO inventory_adjustments (id, organization_id, product_id, delta, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(randomUUID(), orgId, product.id, delta, reason, ts);
    return { products: await listProducts(db, orgId) };
  });
}

export async function expireOwnTestSubscription(db, user, session) {
  if (process.env.NODE_ENV === 'production') throw new HttpError(404, 'Not found.', 'NOT_FOUND');
  if (!String(user.email || '').endsWith('@dukaanos.test')) {
    throw new HttpError(403, 'Only a development test account can expire its own subscription.', 'FORBIDDEN');
  }
  const ctx = await orgContext(db, user, session);
  const ts = nowIso();
  const yesterday = addDays(ts, -1);
  const result = await db.prepare(
    `UPDATE subscriptions
     SET status = 'expired', trial_end = COALESCE(trial_end, ?), expires_at = ?, renewal_status = 'expired', updated_at = ?
     WHERE organization_id = ?`
  ).run(yesterday, yesterday, ts, ctx.raw.org.id);
  if (!result.changes) throw new HttpError(404, 'Subscription not found.', 'NOT_FOUND');
  await recordEvent(db, ctx.raw.org.id, null, 'development_expired', { email: user.email });
  return await billingSummary(db, user, session);
}

async function warehouseRows(db, orgId) {
  return (await db.prepare(
    `SELECT w.id, w.name, w.is_default, w.created_at,
            COALESCE(SUM(s.qty), 0) AS units
     FROM warehouses w
     LEFT JOIN warehouse_stock s ON s.warehouse_id = w.id
     WHERE w.organization_id = ?
     GROUP BY w.id
     ORDER BY w.is_default DESC, w.created_at`
  ).all(orgId)).map((row) => ({
    id: row.id,
    name: row.name,
    isDefault: Boolean(row.is_default),
    units: Number(row.units || 0),
  }));
}

export async function listWarehouses(db, user, session) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'warehouses');
  return { warehouses: await warehouseRows(db, ctx.raw.org.id) };
}

export async function createWarehouse(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'warehouses');
  const name = str(input.name, 120);
  if (!name) throw new HttpError(400, 'Warehouse name is required.', 'VALIDATION');
  const orgId = ctx.raw.org.id;
  const count = (await db.prepare('SELECT COUNT(*) AS n FROM warehouses WHERE organization_id = ?').get(orgId)).n;
  if (plansEnforced() && !isWithinLimit(count, ctx.limits.warehouses)) {
    throw new HttpError(403, 'This plan has reached its warehouse limit.', 'LIMIT_REACHED');
  }
  const id = randomUUID();
  const ts = nowIso();
  const isFirst = count === 0;
  await db.prepare(
    'INSERT INTO warehouses (id, organization_id, name, is_default, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, orgId, name, isFirst ? 1 : 0, ts);
  if (isFirst) {
    const products = await db.prepare('SELECT product_id, stock FROM inventory WHERE organization_id = ?').all(orgId);
    const insert = db.prepare(
      'INSERT INTO warehouse_stock (id, organization_id, warehouse_id, product_id, qty) VALUES (?, ?, ?, ?, ?)'
    );
    for (const product of products) await insert.run(randomUUID(), orgId, id, product.product_id, Number(product.stock || 0));
  }
  await recordAudit(db, orgId, user.id, 'warehouse.created', id, name);
  return { warehouses: await warehouseRows(db, orgId) };
}

export async function transferStock(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'transfers');
  const qty = Math.floor(Number(input.qty));
  if (!Number.isFinite(qty) || qty < 1) throw new HttpError(400, 'Enter a quantity of at least 1.', 'VALIDATION');
  const orgId = ctx.raw.org.id;
  return await withTransaction(db, async () => {
    const product = await db.prepare('SELECT id, name FROM products WHERE id = ? AND organization_id = ?').get(input.productId, orgId);
    if (!product) throw new HttpError(404, 'Product not found.', 'NOT_FOUND');
    const from = await db.prepare('SELECT * FROM warehouses WHERE id = ? AND organization_id = ?').get(input.fromWarehouseId, orgId);
    const to = await db.prepare('SELECT * FROM warehouses WHERE id = ? AND organization_id = ?').get(input.toWarehouseId, orgId);
    if (!from || !to || from.id === to.id) throw new HttpError(400, 'Choose two different warehouses in this workspace.', 'VALIDATION');
    const source = await db.prepare('SELECT * FROM warehouse_stock WHERE warehouse_id = ? AND product_id = ?').get(from.id, product.id);
    const onHand = Number(source?.qty || 0);
    if (onHand < qty) throw new HttpError(400, `${product.name} has ${onHand} in ${from.name}.`, 'INSUFFICIENT_STOCK');
    const ts = nowIso();
    await db.prepare('UPDATE warehouse_stock SET qty = ? WHERE id = ?').run(onHand - qty, source.id);
    const dest = await db.prepare('SELECT * FROM warehouse_stock WHERE warehouse_id = ? AND product_id = ?').get(to.id, product.id);
    if (dest) await db.prepare('UPDATE warehouse_stock SET qty = ? WHERE id = ?').run(Number(dest.qty || 0) + qty, dest.id);
    else {
      await db.prepare(
        'INSERT INTO warehouse_stock (id, organization_id, warehouse_id, product_id, qty) VALUES (?, ?, ?, ?, ?)'
      ).run(randomUUID(), orgId, to.id, product.id, qty);
    }
    const total = (await db.prepare(
      'SELECT COALESCE(SUM(qty), 0) AS n FROM warehouse_stock WHERE organization_id = ? AND product_id = ?'
    ).get(orgId, product.id)).n;
    await db.prepare('UPDATE inventory SET stock = ?, updated_at = ? WHERE product_id = ? AND organization_id = ?').run(total, ts, product.id, orgId);
    const transferId = randomUUID();
    await db.prepare(
      `INSERT INTO stock_transfers (id, organization_id, product_id, from_warehouse_id, to_warehouse_id, qty, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(transferId, orgId, product.id, from.id, to.id, qty, ts);
    await recordAudit(db, orgId, user.id, 'stock.transferred', transferId, `${qty} ${product.name}`);
    return { transferId, warehouses: await warehouseRows(db, orgId), products: await listProducts(db, orgId) };
  });
}

export async function listBranches(db, user, session) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'multiLocation');
  return {
    branches: (await db.prepare(
      'SELECT id, name, location, created_at FROM branches WHERE organization_id = ? ORDER BY created_at'
    ).all(ctx.raw.org.id)).map((row) => ({ id: row.id, name: row.name, location: row.location || '' })),
  };
}

export async function createBranch(db, user, session, input) {
  const ctx = await orgContext(db, user, session);
  assertFeature(ctx, 'multiLocation');
  const name = str(input.name, 120);
  if (!name) throw new HttpError(400, 'Branch name is required.', 'VALIDATION');
  const orgId = ctx.raw.org.id;
  if (plansEnforced()) {
    const count = (await db.prepare('SELECT COUNT(*) AS n FROM branches WHERE organization_id = ?').get(orgId)).n;
    if (!isWithinLimit(count, ctx.limits.locations)) {
      throw new HttpError(403, 'This plan has reached its branch limit.', 'LIMIT_REACHED');
    }
  }
  const id = randomUUID();
  await db.prepare(
    'INSERT INTO branches (id, organization_id, name, location, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, orgId, name, str(input.location, 120), nowIso());
  await recordAudit(db, orgId, user.id, 'branch.created', id, name);
  return await listBranches(db, user, session);
}

export async function listAudit(db, user, session, query) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'audit');
  const { limit, offset } = parsePagination(query, { defaultLimit: 100, maxLimit: 500 });
  const orgId = ctx.raw.org.id;
  const [rows, total] = await Promise.all([
    db.prepare(
      `SELECT id, action, entity, detail, created_at FROM audit_events
       WHERE organization_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?`
    ).all(orgId, limit, offset),
    countOrgRows(db, 'audit_events', orgId),
  ]);
  return {
    events: rows.map((row) => ({
      id: row.id,
      action: row.action,
      entity: row.entity || '',
      detail: row.detail || '',
      createdAt: row.created_at,
    })),
    total,
    limit,
    offset,
    hasMore: offset + rows.length < total,
  };
}

export async function findByBarcode(db, user, session, code) {
  const ctx = await orgContext(db, user, session);
  assertReadable(ctx, 'pos');
  const barcode = str(code, 60);
  if (!barcode) throw new HttpError(400, 'Enter a barcode.', 'VALIDATION');
  const row = await db.prepare(
    `SELECT p.*, i.stock, i.min_stock, i.sold_units
     FROM products p JOIN inventory i ON i.product_id = p.id
     WHERE p.organization_id = ? AND p.barcode = ?`
  ).get(ctx.raw.org.id, barcode);
  if (!row) throw new HttpError(404, 'No product in this workspace uses that barcode.', 'NOT_FOUND');
  return { product: mapProduct(row) };
}
