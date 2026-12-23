import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.PAYMENTS_MODE = 'test';
process.env.PAYMENT_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.PLATFORM_ADMIN_EMAILS = 'admin@dukaanos.test';
process.env.APP_ORIGIN = 'http://localhost:5173';

const { startServer } = await import('./index.js');

let server;
let base;
let dir;

function client() {
  let cookie = '';
  return {
    cookie: () => cookie,
    async send(pathname, { method = 'GET', body, raw, headers = {} } = {}) {
      const response = await fetch(`${base}${pathname}`, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { cookie } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : raw,
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      const text = await response.text();
      let json = {};
      try {
        json = text ? JSON.parse(text) : {};
      } catch {
        json = { raw: text };
      }
      return { status: response.status, json };
    },
  };
}

async function verifiedUser(email, businessName) {
  const guest = await client();
  const registered = await guest.send('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: businessName,
      email,
      password: 'SafePass1',
      businessName,
      businessType: 'Retail',
      country: 'Pakistan',
    },
  });
  assert.equal(registered.status, 201);
  assert.equal(registered.json.devVerificationUrl.includes('token='), true);
  const unverified = await guest.send('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'SafePass1' },
  });
  assert.equal(unverified.status, 403);
  assert.equal(unverified.json.code, 'EMAIL_UNVERIFIED');
  const token = new URL(registered.json.devVerificationUrl).searchParams.get('token');
  const verified = await guest.send('/api/auth/verify', { method: 'POST', body: { token } });
  assert.equal(verified.status, 200);
  const signedIn = await guest.send('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'SafePass1' },
  });
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.json.user.emailVerified, true);
  return guest;
}

before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'dukaanos-'));
  const previousDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgres://invalid.example/should_not_connect';
  try {
    server = await startServer({ dbPath: path.join(dir, 'test.sqlite'), port: 0 });
  } finally {
    if (previousDatabaseUrl == null) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
  }
  assert.equal(server.db.driver, 'sqlite');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  server.db.close();
  rmSync(dir, { recursive: true, force: true });
});

test('a verification link updates only that account and opens its own workspace', async () => {
  const missing = await client().send('/api/auth/verify', { method: 'POST', body: {} });
  assert.equal(missing.status, 400);
  assert.equal(missing.json.code, 'MISSING_TOKEN');
  const invalid = await client().send('/api/auth/verify', { method: 'POST', body: { token: 'not-a-real-token' } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.json.code, 'INVALID_TOKEN');

  const accounts = [
    ['khalid.retail@shop.test', 'Khalid', 'Khalid Traders', 'Retail shop', 'Pakistan', 'PKR'],
    ['userb.wholesale@shop.test', 'User B', 'B Wholesale', 'Wholesale', 'United Arab Emirates', 'AED'],
    ['userc.restaurant@shop.test', 'User C', 'C Restaurant', 'Restaurant', 'United Kingdom', 'GBP'],
    ['userd.supermarket@shop.test', 'User D', 'D Supermarket', 'Supermarket', 'United States', 'USD'],
  ];
  const sessions = [];
  for (const [email, fullName, businessName, businessType, country, currency] of accounts) {
    const guest = await client();
    const registered = await guest.send('/api/auth/register', {
      method: 'POST',
      body: { fullName, email, password: 'SafePass1', businessName, businessType, country },
    });
    assert.equal(registered.status, 201);
    const early = await guest.send('/api/auth/login', { method: 'POST', body: { email, password: 'SafePass1' } });
    assert.equal(early.status, 403);
    assert.equal(early.json.code, 'EMAIL_UNVERIFIED');
    sessions.push({ guest, email, businessName, businessType, country, currency, token: new URL(registered.json.devVerificationUrl).searchParams.get('token') });
  }

  const khalidBefore = await server.db.prepare('SELECT email_verified_at FROM users WHERE email = ?').get('khalid.retail@shop.test');
  assert.equal(khalidBefore.email_verified_at, null);
  const otherFirst = await sessions[1].guest.send('/api/auth/verify', { method: 'POST', body: { token: sessions[1].token } });
  assert.equal(otherFirst.status, 200);
  const khalidStill = await server.db.prepare('SELECT email_verified_at FROM users WHERE email = ?').get('khalid.retail@shop.test');
  assert.equal(khalidStill.email_verified_at, null);

  for (const account of sessions) {
    const verified = await account.guest.send('/api/auth/verify', { method: 'POST', body: { token: account.token } });
    assert.equal(verified.status, 200);
    assert.equal(verified.json.verified, true);
    assert.equal(verified.json.email, account.email);
    const repeat = await account.guest.send('/api/auth/verify', { method: 'POST', body: { token: account.token } });
    assert.equal(repeat.status, 200);
    assert.equal(repeat.json.alreadyVerified, true);
    const saved = await server.db.prepare(`
      SELECT u.email_verified_at AS verifiedAt, o.name, o.business_type AS businessType, o.country, o.currency,
        (SELECT COUNT(*) FROM organization_members WHERE user_id = u.id) AS memberships,
        (SELECT COUNT(*) FROM products WHERE organization_id = o.id) AS products
      FROM users u
      JOIN organization_members m ON m.user_id = u.id
      JOIN organizations o ON o.id = m.organization_id
      WHERE u.email = ?
    `).get(account.email);
    assert.ok(saved.verifiedAt);
    assert.equal(saved.name, account.businessName);
    assert.equal(saved.businessType, account.businessType);
    assert.equal(saved.country, account.country);
    assert.equal(saved.currency, account.currency);
    assert.equal(saved.memberships, 1);
    assert.equal(saved.products, 0);
  }

  const expiredGuest = await client();
  const expiredReg = await expiredGuest.send('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Expired Owner',
      email: 'expired-link@shop.test',
      password: 'SafePass1',
      businessName: 'Expired Shop',
      businessType: 'Services',
      country: 'Pakistan',
    },
  });
  await server.db.prepare(`
    UPDATE email_tokens SET expires_at = '2000-01-01T00:00:00.000Z'
    WHERE user_id = (SELECT id FROM users WHERE email = 'expired-link@shop.test') AND used_at IS NULL
  `).run();
  const expiredToken = new URL(expiredReg.json.devVerificationUrl).searchParams.get('token');
  const expired = await expiredGuest.send('/api/auth/verify', { method: 'POST', body: { token: expiredToken } });
  assert.equal(expired.status, 400);
  assert.equal(expired.json.code, 'EXPIRED_TOKEN');
  assert.equal((await server.db.prepare('SELECT email_verified_at FROM users WHERE email = ?').get('expired-link@shop.test')).email_verified_at, null);

  const usedGuest = await client();
  const usedReg = await usedGuest.send('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Used Owner',
      email: 'used-link@shop.test',
      password: 'SafePass1',
      businessName: 'Used Shop',
      businessType: 'Services',
      country: 'Pakistan',
    },
  });
  const usedToken = new URL(usedReg.json.devVerificationUrl).searchParams.get('token');
  await server.db.prepare(`
    UPDATE email_tokens SET used_at = '2026-12-09T00:00:00.000Z'
    WHERE user_id = (SELECT id FROM users WHERE email = 'used-link@shop.test') AND used_at IS NULL
  `).run();
  const used = await usedGuest.send('/api/auth/verify', { method: 'POST', body: { token: usedToken } });
  assert.equal(used.status, 400);
  assert.equal(used.json.code, 'USED_TOKEN');
  assert.equal((await server.db.prepare('SELECT email_verified_at FROM users WHERE email = ?').get('used-link@shop.test')).email_verified_at, null);

  const orgIds = new Set();
  for (const account of sessions) {
    const signed = await account.guest.send('/api/auth/login', {
      method: 'POST',
      body: { email: account.email, password: 'SafePass1' },
    });
    assert.equal(signed.status, 200);
    assert.equal(signed.json.user.emailVerified, true);
    assert.equal(signed.json.organization.name, account.businessName);
    assert.equal(signed.json.organization.type, account.businessType);
    orgIds.add(signed.json.organization.id);
    const workspace = await account.guest.send('/api/workspace');
    assert.equal(workspace.json.organization.name, account.businessName);
    assert.equal(workspace.json.sales.length, 0);
    await account.guest.send('/api/auth/logout', { method: 'POST' });
    const closed = await account.guest.send('/api/workspace');
    assert.equal(closed.status, 401);
  }
  assert.equal(orgIds.size, 4);
});

test('registering and verifying drops the previous browser session', async () => {
  const existing = await verifiedUser('session-a@shop.test', 'Session A');
  await existing.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  const before = await existing.send('/api/session');
  assert.equal(before.json.organization.name, 'Session A');
  const staleCookie = existing.cookie();
  const userA = before.json.user.id;
  const orgA = before.json.organization.id;

  const registered = await existing.send('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Session B',
      email: 'session-b@shop.test',
      password: 'SafePass1',
      businessName: 'Session B Mart',
      businessType: 'Restaurant',
      country: 'Pakistan',
    },
  });
  assert.equal(registered.status, 201);
  const afterRegister = await existing.send('/api/session');
  assert.equal(afterRegister.json.user, null);
  const staleAfterRegister = await fetch(`${base}/api/workspace`, { headers: { cookie: staleCookie } });
  assert.equal(staleAfterRegister.status, 401);

  const token = new URL(registered.json.devVerificationUrl).searchParams.get('token');
  const verified = await existing.send('/api/auth/verify', { method: 'POST', body: { token } });
  assert.equal(verified.status, 200);
  assert.equal(verified.json.email, 'session-b@shop.test');
  assert.notEqual(verified.json.organizationId, orgA);
  const afterVerify = await existing.send('/api/session');
  assert.equal(afterVerify.json.user, null);

  const loginB = await existing.send('/api/auth/login', {
    method: 'POST',
    body: { email: 'session-b@shop.test', password: 'SafePass1' },
  });
  assert.equal(loginB.status, 200);
  assert.equal(loginB.json.user.email, 'session-b@shop.test');
  assert.notEqual(loginB.json.user.id, userA);
  assert.equal(loginB.json.organization.name, 'Session B Mart');
  assert.notEqual(loginB.json.organization.id, orgA);
  const workspaceB = await existing.send('/api/workspace');
  assert.equal(workspaceB.json.user.id, loginB.json.user.id);
  assert.equal(workspaceB.json.organization.id, loginB.json.organization.id);
  assert.equal(workspaceB.json.sales.length, 0);

  await existing.send('/api/auth/logout', { method: 'POST' });
  const loginA = await existing.send('/api/auth/login', {
    method: 'POST',
    body: { email: 'session-a@shop.test', password: 'SafePass1' },
  });
  assert.equal(loginA.json.user.id, userA);
  assert.equal(loginA.json.organization.id, orgA);
  await existing.send('/api/auth/logout', { method: 'POST' });
  const loginBAgain = await existing.send('/api/auth/login', {
    method: 'POST',
    body: { email: 'session-b@shop.test', password: 'SafePass1' },
  });
  assert.equal(loginBAgain.json.organization.id, loginB.json.organization.id);
  assert.equal(loginBAgain.json.organization.name, 'Session B Mart');
});

test('a signed-out browser cannot read a workspace and a new business starts empty', async () => {
  const anonWorkspace = await fetch(`${base}/api/workspace`);
  assert.equal(anonWorkspace.status, 401);
  const anonSession = await fetch(`${base}/api/session`);
  assert.equal((await anonSession.json()).user, null);

  const unverified = await client();
  const registered = await unverified.send('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Unverified Owner',
      email: 'unverified-gate@shop.test',
      password: 'SafePass1',
      businessName: 'Unverified Mart',
      businessType: 'Retail',
      country: 'Pakistan',
    },
  });
  assert.equal(registered.status, 201);
  const blockedWorkspace = await unverified.send('/api/workspace');
  assert.equal(blockedWorkspace.status, 401);
  const blockedLogin = await unverified.send('/api/auth/login', {
    method: 'POST',
    body: { email: 'unverified-gate@shop.test', password: 'SafePass1' },
  });
  assert.equal(blockedLogin.status, 403);

  const owner = await verifiedUser('empty-a@shop.test', 'Empty A');
  await owner.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  await owner.send('/api/onboarding', {
    method: 'POST',
    body: {
      businessName: 'Empty A',
      businessType: 'Retail',
      country: 'Pakistan',
      address: '1 Empty Road',
      currency: 'PKR',
      phone: '+92 300 3333333',
      financialYear: 'July',
      language: 'en',
    },
  });
  const workspace = await owner.send('/api/workspace');
  assert.equal(workspace.json.organization.name, 'Empty A');
  assert.equal(workspace.json.sales.length, 0);
  assert.equal(workspace.json.products.length, 0);
  assert.equal(workspace.json.customers.length, 0);
  const customer = await owner.send('/api/customers', { method: 'POST', body: { name: 'Only Empty A' } });
  assert.equal(customer.status, 201);
  await owner.send('/api/auth/logout', { method: 'POST' });
  const afterLogout = await owner.send('/api/workspace');
  assert.equal(afterLogout.status, 401);

  const other = await verifiedUser('empty-b@shop.test', 'Empty B');
  await other.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  await other.send('/api/onboarding', {
    method: 'POST',
    body: {
      businessName: 'Empty B',
      businessType: 'Wholesale',
      country: 'Pakistan',
      address: '2 Empty Road',
      currency: 'PKR',
      phone: '+92 300 4444444',
      financialYear: 'January',
      language: 'en',
    },
  });
  const otherWorkspace = await other.send('/api/workspace');
  assert.equal(otherWorkspace.json.organization.name, 'Empty B');
  assert.equal(otherWorkspace.json.customers.some((row) => row.name === 'Only Empty A'), false);
  const leaked = await other.send(`/api/customers/${customer.json.customer.id}`);
  assert.equal(leaked.status, 404);
});

test('registration stores a password hash and isolates two workspaces', async () => {
  const ownerA = await verifiedUser('a@shop.test', 'Shop A');
  const ownerB = await verifiedUser('b@shop.test', 'Shop B');

  const trial = await ownerA.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  assert.equal(trial.status, 200);
  assert.equal(trial.json.next, 'dashboard');
  await ownerA.send('/api/onboarding', {
    method: 'POST',
    body: {
      businessName: 'Shop A',
      businessType: 'Retail',
      country: 'Pakistan',
      address: '1 Market Road',
      currency: 'PKR',
      phone: '+92 300 0000000',
      financialYear: 'July',
      language: 'en',
    },
  });

  await ownerB.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  await ownerB.send('/api/onboarding', {
    method: 'POST',
    body: {
      businessName: 'Shop B',
      businessType: 'Wholesale',
      country: 'Pakistan',
      address: '2 Market Road',
      currency: 'PKR',
      phone: '+92 300 0000001',
      financialYear: 'January',
      language: 'en',
    },
  });

  const created = await ownerA.send('/api/customers', {
    method: 'POST',
    body: { name: 'Only Shop A', city: 'Lahore', organizationId: 'ignored' },
  });
  assert.equal(created.status, 201);
  const customerId = created.json.customer.id;

  const leaked = await ownerB.send(`/api/customers/${customerId}`);
  assert.equal(leaked.status, 404);

  const planted = await ownerB.send('/api/customers', {
    method: 'POST',
    body: { name: "'); DROP TABLE customers; --", organizationId: created.json.customer.id },
  });
  assert.equal(planted.status, 201);

  const workspaceA = await ownerA.send('/api/workspace');
  const workspaceB = await ownerB.send('/api/workspace');
  assert.equal(workspaceA.json.customers.some((customer) => customer.name === 'Only Shop A'), true);
  assert.equal(workspaceA.json.customers.some((customer) => customer.name.includes('DROP TABLE')), false);
  assert.equal(workspaceB.json.customers.some((customer) => customer.name === 'Only Shop A'), false);
  assert.equal(workspaceB.json.organization.name, 'Shop B');
  assert.notEqual(workspaceA.json.organization.id, workspaceB.json.organization.id);

  const product = await ownerA.send('/api/products', {
    method: 'POST',
    body: { name: 'Tea', sku: 'TEA-1', sellingPrice: 100, purchasePrice: 70, stock: 5, minStock: 1 },
  });
  assert.equal(product.status, 201);
  const sale = await ownerA.send('/api/sales', {
    method: 'POST',
    body: {
      customerId: customerId,
      items: [{ productId: product.json.products[0].id, qty: 2 }],
      status: 'Pending',
    },
  });
  assert.equal(sale.status, 201);
  const stolenSale = await ownerB.send('/api/sales', {
    method: 'POST',
    body: { items: [{ productId: product.json.products[0].id, qty: 1 }], status: 'Paid' },
  });
  assert.equal(stolenSale.status, 400);

  const hash = (await server.db.prepare('SELECT password_hash FROM users WHERE email = ?').get('a@shop.test')).password_hash;
  assert.equal(hash.startsWith('scrypt$'), true);
  assert.equal(hash.includes('SafePass1'), false);
});

test('a second signup can still use the free plan without lockouts when plans are unlocked', async () => {
  const again = await client().send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  assert.equal(again.status, 401);

  await server.db.exec('PRAGMA foreign_keys = OFF');
  await server.db.prepare('DELETE FROM users WHERE email = ?').run('a@shop.test');
  await server.db.exec('PRAGMA foreign_keys = ON');

  const owner = await verifiedUser('a@shop.test', 'Shop A Again');
  const trial = await owner.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  assert.equal(trial.status, 200);
  const session = await owner.send('/api/session');
  assert.equal(session.json.entitlements.pos, true);
  assert.equal(session.json.entitlements.audit, true);
  assert.equal(session.json.entitlements.staff, true);
  assert.equal(session.json.limits.products, null);
});

test('paid plans stay inactive until test confirmation or a signed webhook', async () => {
  const owner = await verifiedUser('paid@shop.test', 'Paid Shop');
  const selected = await owner.send('/api/billing/select', { method: 'POST', body: { planId: 'starter' } });
  assert.equal(selected.status, 200);
  assert.equal(selected.json.payment.status, 'pending');
  assert.equal(selected.json.payment.amountPkr, 1500);
  assert.equal(selected.json.payment.currency, 'PKR');

  const early = await owner.send('/api/sales', {
    method: 'POST',
    body: { items: [{ productId: 'missing', qty: 1 }] },
  });
  assert.equal(early.status, 403);
  assert.equal(early.json.code, 'SUBSCRIPTION_INACTIVE');

  const clickOnly = await owner.send('/api/billing/test-confirm', {
    method: 'POST',
    body: { paymentId: selected.json.payment.id },
  });
  assert.equal(clickOnly.status, 400);

  process.env.PAYMENTS_MODE = 'live';
  const blocked = await owner.send('/api/billing/test-confirm', {
    method: 'POST',
    body: { paymentId: selected.json.payment.id, acknowledgement: 'CONFIRM TEST PAYMENT' },
  });
  assert.equal(blocked.status, 403);
  process.env.PAYMENTS_MODE = 'test';

  const confirmed = await owner.send('/api/billing/test-confirm', {
    method: 'POST',
    body: { paymentId: selected.json.payment.id, acknowledgement: 'CONFIRM TEST PAYMENT' },
  });
  assert.equal(confirmed.status, 200);
  const session = await owner.send('/api/session');
  assert.equal(session.json.subscription.status, 'active');
  assert.equal(session.json.subscription.planId, 'starter');

  const renewOwner = await verifiedUser('renew@shop.test', 'Renew Shop');
  const pending = await renewOwner.send('/api/billing/select', { method: 'POST', body: { planId: 'growth' } });
  const payload = JSON.stringify({ id: 'evt_1', paymentId: pending.json.payment.id, status: 'succeeded' });
  const bad = await client().send('/api/billing/webhook', {
    method: 'POST',
    raw: payload,
    headers: { 'content-type': 'application/json', 'x-dukaanos-signature': 'deadbeef' },
  });
  assert.equal(bad.status, 401);
  const signature = createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET).update(payload).digest('hex');
  const good = await client().send('/api/billing/webhook', {
    method: 'POST',
    raw: payload,
    headers: { 'content-type': 'application/json', 'x-dukaanos-signature': signature },
  });
  assert.equal(good.status, 200);
  const duplicate = await client().send('/api/billing/webhook', {
    method: 'POST',
    raw: payload,
    headers: { 'content-type': 'application/json', 'x-dukaanos-signature': signature },
  });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.json.duplicate, true);
  const events = (await server.db.prepare(
    'SELECT COUNT(*) AS n FROM subscription_events WHERE idempotency_key = ?'
  ).get('webhook:evt_1')).n;
  assert.equal(events, 1);
});

test('expired subscriptions block writes and preserve workspace records', async () => {
  const owner = await verifiedUser('expire@shop.test', 'Expiring Shop');
  await owner.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  await owner.send('/api/onboarding', {
    method: 'POST',
    body: {
      businessName: 'Expiring Shop',
      businessType: 'Retail',
      country: 'Pakistan',
      address: '3 Road',
      currency: 'PKR',
      financialYear: 'January',
      language: 'en',
    },
  });
  const product = await owner.send('/api/products', {
    method: 'POST',
    body: { name: 'Rice', sku: 'RICE-1', sellingPrice: 50, purchasePrice: 30, stock: 4, minStock: 1 },
  });
  const orgId = (await owner.send('/api/session')).json.organization.id;
  await server.db.prepare(`UPDATE subscriptions SET status = 'trialing', trial_end = ?, expires_at = ? WHERE organization_id = ?`).run(
    '2020-01-01T00:00:00.000Z',
    '2020-01-01T00:00:00.000Z',
    orgId
  );
  const workspace = await owner.send('/api/workspace');
  assert.equal(workspace.json.subscription.status, 'expired');
  assert.equal(workspace.json.accessMode, 'readonly');
  assert.equal(workspace.json.products.length, 1);
  const blocked = await owner.send('/api/sales', {
    method: 'POST',
    body: { items: [{ productId: product.json.products[0].id, qty: 1 }], status: 'Paid' },
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.code, 'SUBSCRIPTION_INACTIVE');
});

test('platform admin routes reject customers and allow the configured admin email', async () => {
  const customer = await verifiedUser('customer@shop.test', 'Customer Shop');
  await customer.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  const denied = await customer.send('/api/admin/overview');
  assert.equal(denied.status, 403);

  const admin = await verifiedUser('admin@dukaanos.test', 'Platform');
  const overview = await admin.send('/api/admin/overview');
  assert.equal(overview.status, 200);
  assert.equal(typeof overview.json.users, 'number');
  assert.equal(overview.json.users > 0, true);
});

test('sales refuse short stock and invoice status updates the customer balance', async () => {
  const owner = await verifiedUser('stock@shop.test', 'Stock Shop');
  await owner.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  await owner.send('/api/onboarding', {
    method: 'POST',
    body: {
      businessName: 'Stock Shop',
      businessType: 'Retail',
      country: 'Pakistan',
      address: '3 Market Road',
      currency: 'PKR',
      phone: '+92 300 1111111',
      financialYear: 'July',
      language: 'en',
    },
  });
  const customer = await owner.send('/api/customers', { method: 'POST', body: { name: 'Khata Customer' } });
  const product = await owner.send('/api/products', {
    method: 'POST',
    body: { name: 'Flour', sku: 'FLOUR-1', sellingPrice: 100, purchasePrice: 60, stock: 2, minStock: 1 },
  });
  const productId = product.json.products[0].id;
  const short = await owner.send('/api/sales', {
    method: 'POST',
    body: { customerId: customer.json.customer.id, items: [{ productId, qty: 3 }], status: 'Pending' },
  });
  assert.equal(short.status, 400);
  const sale = await owner.send('/api/sales', {
    method: 'POST',
    body: {
      customerId: customer.json.customer.id,
      items: [{ productId, qty: 2 }],
      status: 'Pending',
      paymentMethod: 'Easypaisa',
    },
  });
  assert.equal(sale.status, 201);
  assert.equal(sale.json.products.find((item) => item.id === productId).stock, 0);
  const balance = sale.json.customers.find((item) => item.id === customer.json.customer.id).outstandingBalance;
  assert.equal(balance > 0, true);
  const paid = await owner.send(`/api/sales/${sale.json.sale.id}`, { method: 'PATCH', body: { status: 'Paid' } });
  assert.equal(paid.json.customers.find((item) => item.id === customer.json.customer.id).outstandingBalance, 0);
  const adjusted = await owner.send('/api/inventory/adjust', {
    method: 'POST',
    body: { productId, delta: 4, reason: 'Count correction' },
  });
  assert.equal(adjusted.status, 200);
  assert.equal(adjusted.json.products.find((item) => item.id === productId).stock, 4);
  const badMethod = await owner.send('/api/sales', {
    method: 'POST',
    body: { items: [{ productId, qty: 1 }], paymentMethod: 'Gift card' },
  });
  assert.equal(badMethod.status, 400);
});

test('postgres migration enables row level security for every tenant table', () => {
  const sqlite = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  const postgres = readFileSync(new URL('../supabase/migrations/20261208000000_init.sql', import.meta.url), 'utf8');
  const manual = readFileSync(new URL('../supabase/migrations/20261214000000_manual_payments.sql', import.meta.url), 'utf8');
  const security = readFileSync(new URL('../supabase/migrations/20261215000000_payment_verification_security.sql', import.meta.url), 'utf8');
  assert.match(sqlite, /CREATE TABLE IF NOT EXISTS manual_payment_requests\b/);
  assert.match(sqlite, /CREATE TABLE IF NOT EXISTS platform_payment_config\b/);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS manual_payment_requests\b/i);
  assert.match(manual, /ALTER TABLE manual_payment_requests ENABLE ROW LEVEL SECURITY/i);
  assert.match(manual, /ALTER TABLE manual_payment_requests FORCE ROW LEVEL SECURITY/i);
  assert.match(security, /CREATE TABLE IF NOT EXISTS platform_payment_config\b/i);
  assert.match(security, /ALTER TABLE platform_payment_config ENABLE ROW LEVEL SECURITY/i);
  assert.match(security, /ALTER TABLE platform_payment_config FORCE ROW LEVEL SECURITY/i);
  const tables = [
    'profiles',
    'organizations',
    'organization_members',
    'subscriptions',
    'subscription_plans',
    'subscription_events',
    'products',
    'inventory',
    'inventory_adjustments',
    'sales',
    'purchases',
    'customers',
    'suppliers',
    'expenses',
    'payments',
    'payment_receipts',
    'business_settings',
    'document_returns',
    'idempotency_keys',
    'warehouses',
    'warehouse_stock',
    'stock_transfers',
    'branches',
    'audit_events',
  ];
  for (const table of tables) {
    assert.match(sqlite, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`));
    assert.match(postgres, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`, 'i'));
    assert.match(postgres, new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`, 'i'));
    assert.match(postgres, new RegExp(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`, 'i'));
  }
  assert.equal(postgres.includes('service_role'), false);
});

test('returns, receiving, and repeated requests do not duplicate stock', async () => {
  const owner = await verifiedUser('returns@shop.test', 'Return Shop');
  await owner.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  await owner.send('/api/onboarding', {
    method: 'POST',
    body: {
      businessName: 'Return Shop',
      businessType: 'Retail',
      country: 'Pakistan',
      address: '4 Market Road',
      currency: 'PKR',
      phone: '+92 300 2222222',
      financialYear: 'July',
      language: 'en',
    },
  });
  const product = await owner.send('/api/products', {
    method: 'POST',
    body: { name: 'Sugar', sku: 'SUGAR-1', sellingPrice: 80, purchasePrice: 50, stock: 5, minStock: 1 },
  });
  const productId = product.json.products[0].id;
  const sale = await owner.send('/api/sales', {
    method: 'POST',
    headers: { 'Idempotency-Key': 'sale-once' },
    body: { items: [{ productId, qty: 2 }], status: 'Pending', paymentMethod: 'Cash' },
  });
  assert.equal(sale.status, 201);
  const repeated = await owner.send('/api/sales', {
    method: 'POST',
    headers: { 'Idempotency-Key': 'sale-once' },
    body: { items: [{ productId, qty: 2 }], status: 'Pending', paymentMethod: 'Cash' },
  });
  assert.equal(repeated.status, 201);
  assert.equal(repeated.json.sale.id, sale.json.sale.id);
  assert.equal(repeated.json.products.find((item) => item.id === productId).stock, 3);
  const returned = await owner.send(`/api/sales/${sale.json.sale.id}/return`, { method: 'POST', body: { reason: 'Customer changed mind' } });
  assert.equal(returned.status, 200);
  assert.equal(returned.json.sale.status, 'Returned');
  assert.equal(returned.json.products.find((item) => item.id === productId).stock, 5);
  const again = await owner.send(`/api/sales/${sale.json.sale.id}/return`, { method: 'POST', body: {} });
  assert.equal(again.json.alreadyReturned, true);
  assert.equal(again.json.products.find((item) => item.id === productId).stock, 5);
  const other = await verifiedUser('other-returns@shop.test', 'Other Return Shop');
  await other.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  const leaked = await other.send(`/api/sales/${sale.json.sale.id}/return`, { method: 'POST', body: {} });
  assert.equal(leaked.status, 404);

  const deferred = await owner.send('/api/purchases', {
    method: 'POST',
    body: { items: [{ productId, qty: 4, unitCost: 40 }], paymentStatus: 'Unpaid', receiveLater: true },
  });
  assert.equal(deferred.status, 201);
  assert.equal(deferred.json.purchase.stockReceived, false);
  assert.equal(deferred.json.products.find((item) => item.id === productId).stock, 5);
  const received = await owner.send(`/api/purchases/${deferred.json.purchase.id}/receive`, { method: 'POST', body: {} });
  assert.equal(received.json.products.find((item) => item.id === productId).stock, 9);
  const receivedAgain = await owner.send(`/api/purchases/${deferred.json.purchase.id}/receive`, { method: 'POST', body: {} });
  assert.equal(receivedAgain.json.alreadyReceived, true);
  assert.equal(receivedAgain.json.products.find((item) => item.id === productId).stock, 9);
  const purchaseReturn = await owner.send(`/api/purchases/${deferred.json.purchase.id}/return`, { method: 'POST', body: { reason: 'Damaged' } });
  assert.equal(purchaseReturn.json.products.find((item) => item.id === productId).stock, 5);
  const movements = await owner.send('/api/inventory/movements');
  assert.equal(movements.status, 200);
  assert.equal(movements.json.movements.some((row) => row.reason.includes(sale.json.sale.id)), true);
});

test('plan permissions enforce Free (all), Starter (basic), Growth (mid), and Business (all)', async () => {
  const invalid = await client().send('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Bad Plan',
      email: 'bad-plan@shop.test',
      password: 'SafePass1',
      businessName: 'Bad Plan Shop',
      businessType: 'Retail shop',
      country: 'Pakistan',
      planId: 'enterprise',
    },
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.json.code, 'PLAN_NOT_FOUND');
  assert.equal(await server.db.prepare('SELECT id FROM users WHERE email = ?').get('bad-plan@shop.test'), undefined);

  async function chosenPlan(email, planId, businessName) {
    const guest = await client();
    const registered = await guest.send('/api/auth/register', {
      method: 'POST',
      body: {
        fullName: businessName,
        email,
        password: 'SafePass1',
        businessName,
        businessType: 'Retail shop',
        country: 'Pakistan',
        planId,
      },
    });
    assert.equal(registered.status, 201);
    assert.equal(registered.json.planId, planId);
    const token = new URL(registered.json.devVerificationUrl).searchParams.get('token');
    const verified = await guest.send('/api/auth/verify', { method: 'POST', body: { token } });
    assert.equal(verified.status, 200);
    const signed = await guest.send('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'SafePass1' },
    });
    assert.equal(signed.status, 200);
    return { guest, signed };
  }

  async function activate(account) {
    const billing = await account.guest.send('/api/billing');
    assert.equal(billing.status, 200);
    const current = await account.guest.send('/api/session');
    const payment = billing.json.history.find((item) => item.status === 'pending' && item.planId === current.json.subscription.planId);
    assert.ok(payment);
    const confirmed = await account.guest.send('/api/billing/test-confirm', {
      method: 'POST',
      body: { paymentId: payment.id, acknowledgement: 'CONFIRM TEST PAYMENT' },
    });
    assert.equal(confirmed.status, 200);
    const session = await account.guest.send('/api/session');
    assert.equal(session.json.subscription.status, 'active');
    return session;
  }

  // Free ($0): ALL features unlocked, including every Business feature.
  const free = await chosenPlan('plan-trial@shop.test', 'trial', 'Free Shop');
  assert.equal(free.signed.json.subscription.planId, 'trial');
  assert.equal(free.signed.json.subscription.status, 'active');
  assert.equal(free.signed.json.entitlements.sales, true);
  assert.equal(free.signed.json.entitlements.pos, true);
  assert.equal(free.signed.json.entitlements.suppliers, true);
  assert.equal(free.signed.json.entitlements.purchases, true);
  assert.equal(free.signed.json.entitlements.payments, true);
  assert.equal(free.signed.json.entitlements.expenses, true);
  assert.equal(free.signed.json.entitlements.analytics, true);
  assert.equal(free.signed.json.entitlements.warehouses, true);
  assert.equal(free.signed.json.entitlements.transfers, true);
  assert.equal(free.signed.json.entitlements.multiLocation, true);
  assert.equal(free.signed.json.entitlements.staff, true);
  assert.equal(free.signed.json.entitlements.audit, true);
  assert.equal(free.signed.json.limits.products, null);
  assert.equal(free.signed.json.limits.members, null);

  const customer = await free.guest.send('/api/customers', { method: 'POST', body: { name: 'Free Only Customer' } });
  assert.equal(customer.status, 201);
  assert.equal((await free.guest.send('/api/suppliers', { method: 'POST', body: { name: 'Free Supplier' } })).status, 201);
  assert.equal((await free.guest.send('/api/warehouses', { method: 'POST', body: { name: 'Warehouse 1' } })).status, 201);
  assert.equal((await free.guest.send('/api/warehouses', { method: 'POST', body: { name: 'Warehouse 2' } })).status, 201);
  assert.equal((await free.guest.send('/api/branches', { method: 'POST', body: { name: 'Branch 1', location: 'Lahore' } })).status, 201);
  assert.equal((await free.guest.send('/api/branches', { method: 'POST', body: { name: 'Branch 2', location: 'Karachi' } })).status, 201);
  const audit = await free.guest.send('/api/audit');
  assert.equal(audit.status, 200);
  assert.equal(audit.json.events.some((event) => event.action === 'branch.created'), true);

  // Starter ($30/mo): pending until confirmed, then basic features only.
  const starter = await chosenPlan('plan-starter@shop.test', 'starter', 'Starter Shop');
  assert.equal(starter.signed.json.subscription.planId, 'starter');
  assert.equal(starter.signed.json.subscription.status, 'pending_payment');
  assert.equal(starter.signed.json.accessMode, 'setup');
  assert.equal(starter.signed.json.entitlements.sales, undefined);
  assert.equal((await starter.guest.send('/api/sales', { method: 'POST', body: { items: [{ productId: 'x', qty: 1 }] } })).status, 403);

  const starterLive = await activate(starter);
  assert.equal(starterLive.json.entitlements.sales, true);
  assert.equal(starterLive.json.entitlements.inventory, true);
  assert.equal(starterLive.json.entitlements.customers, true);
  assert.equal(starterLive.json.entitlements.reports, true);
  assert.equal(starterLive.json.entitlements.pos, false);
  assert.equal(starterLive.json.entitlements.purchases, false);
  assert.equal(starterLive.json.entitlements.suppliers, false);
  assert.equal(starterLive.json.entitlements.expenses, false);
  assert.equal(starterLive.json.entitlements.payments, false);
  assert.equal(starterLive.json.entitlements.analytics, false);
  assert.equal(starterLive.json.entitlements.warehouses, false);
  assert.equal(starterLive.json.entitlements.multiLocation, false);
  assert.equal(starterLive.json.entitlements.staff, false);
  assert.equal(starterLive.json.entitlements.audit, false);

  assert.equal((await starter.guest.send('/api/products', { method: 'POST', body: { name: 'Tea', sku: 'S-TEA', sellingPrice: 100, purchasePrice: 60, stock: 5, minStock: 1 } })).status, 201);
  assert.equal((await starter.guest.send('/api/customers', { method: 'POST', body: { name: 'Starter Customer' } })).status, 201);
  const sBlockedSupplier = await starter.guest.send('/api/suppliers', { method: 'POST', body: { name: 'Locked Supplier' } });
  assert.equal(sBlockedSupplier.status, 403);
  assert.equal(sBlockedSupplier.json.code, 'FEATURE_NOT_IN_PLAN');
  assert.equal((await starter.guest.send('/api/expenses', { method: 'POST', body: { title: 'Rent', amount: 100 } })).status, 403);
  assert.equal((await starter.guest.send('/api/warehouses', { method: 'POST', body: { name: 'Back Room' } })).status, 403);
  assert.equal((await starter.guest.send('/api/products/barcode/12345')).status, 403);
  assert.equal((await starter.guest.send('/api/audit')).status, 403);
  assert.equal((await starter.guest.send('/api/branches', { method: 'POST', body: { name: 'Second' } })).status, 403);

  // Dashboard summary zeroes locked supplier payables on Starter while keeping sales/stock metrics.
  const starterSummary = await starter.guest.send('/api/dashboard/summary');
  assert.equal(starterSummary.status, 200);
  assert.equal(starterSummary.json.productCount, 1);
  assert.equal(starterSummary.json.supplierPayables, 0);

  // Growth ($60/mo): Starter + POS, barcode, purchases, suppliers, payments, expenses, advanced reports, warehouses, transfers.
  const growth = await chosenPlan('plan-growth@shop.test', 'growth', 'Growth Shop');
  const growthLive = await activate(growth);
  assert.equal(growthLive.json.entitlements.pos, true);
  assert.equal(growthLive.json.entitlements.purchases, true);
  assert.equal(growthLive.json.entitlements.suppliers, true);
  assert.equal(growthLive.json.entitlements.payments, true);
  assert.equal(growthLive.json.entitlements.expenses, true);
  assert.equal(growthLive.json.entitlements.analytics, true);
  assert.equal(growthLive.json.entitlements.export, true);
  assert.equal(growthLive.json.entitlements.warehouses, true);
  assert.equal(growthLive.json.entitlements.transfers, true);
  assert.equal(growthLive.json.entitlements.multiLocation, false);
  assert.equal(growthLive.json.entitlements.staff, false);
  assert.equal(growthLive.json.entitlements.audit, false);

  assert.equal((await growth.guest.send('/api/suppliers', { method: 'POST', body: { name: 'Growth Supplier' } })).status, 201);
  assert.equal((await growth.guest.send('/api/warehouses', { method: 'POST', body: { name: 'Growth WH' } })).status, 201);
  assert.equal((await growth.guest.send('/api/branches', { method: 'POST', body: { name: 'Locked Branch' } })).status, 403);
  assert.equal((await growth.guest.send('/api/members', { method: 'POST', body: { email: 'plan-starter@shop.test', role: 'staff' } })).status, 403);
  assert.equal((await growth.guest.send('/api/audit')).status, 403);

  // Business ($100/mo): ALL features unlocked.
  const business = await chosenPlan('plan-business@shop.test', 'business', 'Business Shop');
  const businessLive = await activate(business);
  assert.equal(businessLive.json.entitlements.multiLocation, true);
  assert.equal(businessLive.json.entitlements.staff, true);
  assert.equal(businessLive.json.entitlements.audit, true);
  assert.equal(businessLive.json.entitlements.consolidated, true);
  assert.equal(businessLive.json.entitlements.advancedInventory, true);
  assert.equal((await business.guest.send('/api/branches', { method: 'POST', body: { name: 'Main Branch', location: 'Lahore' } })).status, 201);
  assert.equal((await business.guest.send('/api/audit')).status, 200);

  // Tenant isolation holds across plans.
  const stolen = await starter.guest.send(`/api/customers/${customer.json.customer.id}`);
  assert.equal(stolen.status, 404);
  const p1 = await free.guest.send('/api/products', {
    method: 'POST',
    body: { name: 'Scalable Oil', sku: 'OIL-1', barcode: '890123456', sellingPrice: 500, purchasePrice: 350, stock: 2, minStock: 5 },
  });
  assert.equal(p1.status, 201);
  assert.equal((await free.guest.send('/api/products/barcode/890123456')).status, 200);
  assert.equal((await growth.guest.send('/api/products/barcode/890123456')).status, 404);
  const page = await free.guest.send('/api/products?limit=1&offset=0');
  assert.equal(page.status, 200);
  assert.equal(page.json.items.length, 1);
  const summary = await free.guest.send('/api/dashboard/summary');
  assert.equal(summary.status, 200);
  assert.equal(summary.json.stockAlerts, 1);
});

test('session refresh revokes the previous cookie and health reports readiness', async () => {
  const health = await fetch(`${base}/api/health/live`);
  assert.equal(health.status, 200);
  const ready = await fetch(`${base}/api/health/ready`);
  assert.equal((await ready.json()).ok, true);
  const guest = await client();
  const registered = await guest.send('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Refresh User',
      email: 'refresh@shop.test',
      password: 'SafePass1',
      businessName: 'Refresh Shop',
      businessType: 'Retail',
      country: 'Pakistan',
    },
  });
  assert.equal(registered.json.emailDelivery.delivered, false);
  assert.equal(registered.json.emailDelivery.code, 'SMTP_NOT_CONFIGURED');
  const token = new URL(registered.json.devVerificationUrl).searchParams.get('token');
  await guest.send('/api/auth/verify-email', { method: 'POST', body: { token } });
  const signedIn = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'refresh@shop.test', password: 'SafePass1' }),
  });
  const firstCookie = (signedIn.headers.get('set-cookie') || '').split(';')[0];
  assert.equal(signedIn.status, 200);
  const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: firstCookie } });
  assert.equal((await me.json()).user.email, 'refresh@shop.test');
  const refreshed = await fetch(`${base}/api/auth/refresh`, { method: 'POST', headers: { cookie: firstCookie } });
  const nextCookie = (refreshed.headers.get('set-cookie') || '').split(';')[0];
  assert.equal(refreshed.status, 200);
  assert.notEqual(nextCookie, firstCookie);
  const stale = await fetch(`${base}/api/auth/me`, { headers: { cookie: firstCookie } });
  assert.equal(stale.status, 401);
  const current = await fetch(`${base}/api/auth/me`, { headers: { cookie: nextCookie } });
  assert.equal(current.status, 200);
});

test('email is delivered only when the SMTP server accepts it', async () => {
  const { createServer } = await import('node:net');
  const { sendMail } = await import('./mail.js');
  const smtp = createServer((socket) => {
    socket.write('220 ready\r\n');
    let collecting = false;
    socket.on('data', (chunk) => {
      const text = chunk.toString();
      if (collecting) {
        if (text.includes('\n.\r\n') || text.trim() === '.') {
          collecting = false;
          socket.write('250 accepted\r\n');
        }
        return;
      }
      if (text.startsWith('DATA')) {
        collecting = true;
        socket.write('354 go\r\n');
        return;
      }
      socket.write('250 ok\r\n');
    });
  });
  await new Promise((resolve) => smtp.listen(0, '127.0.0.1', resolve));
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(smtp.address().port);
  process.env.SMTP_FROM = 'mail@dukaanos.test';
  delete process.env.SMTP_USER;
  const accepted = await sendMail({ to: 'person@shop.test', subject: 'Verify', text: 'Use the link once.' });
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_FROM;
  smtp.close();
  assert.equal(accepted.delivered, true);
  const missing = await sendMail({ to: 'person@shop.test', subject: 'Verify', text: 'no server' });
  assert.equal(missing.delivered, false);
  assert.equal(missing.code, 'SMTP_NOT_CONFIGURED');
});

test('cross-site browser origin receives CORS and a secure session cookie', async () => {
  process.env.APP_ORIGINS = 'https://dukaanos-six.vercel.app';
  const health = await fetch(`${base}/api/health`, { headers: { Origin: 'https://dukaanos-six.vercel.app' } });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('access-control-allow-origin'), 'https://dukaanos-six.vercel.app');
  assert.equal(health.headers.get('access-control-allow-credentials'), 'true');
  const body = await health.json();
  assert.equal(body.service, 'dukaanos-api');
  const preflight = await fetch(`${base}/api/auth/login`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://dukaanos-six.vercel.app', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://dukaanos-six.vercel.app');
  const blocked = await fetch(`${base}/api/health`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(blocked.status, 403);
  const guest = await client();
  const registered = await guest.send('/api/auth/register', {
    method: 'POST',
    headers: { Origin: 'https://dukaanos-six.vercel.app' },
    body: {
      fullName: 'Cross Site',
      email: 'cross-site@dukaanos.test',
      password: 'SafePass1',
      businessName: 'Cross Site Mart',
      businessType: 'Retail',
      country: 'Pakistan',
    },
  });
  const token = new URL(registered.json.devVerificationUrl).searchParams.get('token');
  await guest.send('/api/auth/verify', { method: 'POST', body: { token } });
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { Origin: 'https://dukaanos-six.vercel.app', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'cross-site@dukaanos.test', password: 'SafePass1' }),
  });
  const cookie = response.headers.get('set-cookie') || '';
  assert.equal(response.status, 200);
  assert.match(cookie, /SameSite=None/i);
  assert.match(cookie, /Secure/i);
  assert.match(cookie, /Partitioned/i);
  delete process.env.APP_ORIGINS;
});

test('manual Easypaisa & JazzCash PKR payments enforce receiver 03311367234, validation, duplicate protection, atomic admin approval, rejection & resubmission', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const fakePng = Buffer.from('not-actually-a-png-file-payload-1234567890').toString('base64');
  const validChecks = {
    bankRecordVerified: true,
    amountVerified: true,
    recipientVerified: true,
    referenceVerified: true,
    receiptVerified: true,
  };

  // Verify public PKR catalogue prices.
  const plansRes = await client().send('/api/plans');
  assert.equal(plansRes.status, 200);
  const byId = Object.fromEntries(plansRes.json.plans.map((p) => [p.id, p]));
  assert.equal(byId.trial.pricePkr, 0);
  assert.equal(byId.starter.pricePkr, 1500);
  assert.equal(byId.growth.pricePkr, 2000);
  assert.equal(byId.business.pricePkr, 3000);

  const payer = await verifiedUser('pay-now@shop.test', 'Pay Shop');
  const selected = await payer.send('/api/billing/select', { method: 'POST', body: { planId: 'starter' } });
  assert.equal(selected.status, 200);
  const other = await verifiedUser('pay-other@shop.test', 'Other Shop');
  await other.send('/api/billing/select', { method: 'POST', body: { planId: 'growth' } });

  // Easypaisa and JazzCash with receiver 03311367234 are ready out of the box in PKR.
  const checkoutView = await payer.send('/api/billing/manual-payment');
  assert.equal(checkoutView.status, 200);
  assert.equal(checkoutView.json.instructions.configured, true);
  assert.equal(checkoutView.json.instructions.receiverNumber, '03311367234');
  assert.equal(checkoutView.json.instructions.amountPkr, 1500);
  assert.equal(checkoutView.json.instructions.currency, 'PKR');
  assert.equal(checkoutView.json.instructions.paymentMethods.some((m) => m.id === 'easypaisa'), true);
  assert.equal(checkoutView.json.instructions.paymentMethods.some((m) => m.id === 'jazzcash'), true);

  // Reject USD payments for subscriptions.
  const usdAttempt = await payer.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'easypaisa',
      paymentCurrency: 'USD',
      reportedAmount: 30,
      referenceId: 'EP-USD-BLOCK',
      senderName: 'Ali Khan',
      senderAccount: '03001112233',
      recipientEntered: '03311367234',
      paymentDate: '2026-12-24T10:00',
      receiptConfirmedSuccess: true,
      receipt: { name: 'receipt.png', type: 'image/png', data: png },
    },
  });
  assert.equal(usdAttempt.status, 400);

  // Reject fake magic bytes and missing receipt.
  const badMagic = await payer.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'easypaisa',
      paymentCurrency: 'PKR',
      reportedAmount: 1500,
      referenceId: 'EP-BAD-MAGIC',
      senderName: 'Ali Khan',
      senderAccount: '03001112233',
      recipientEntered: '03311367234',
      paymentDate: '2026-12-24T10:00',
      receiptConfirmedSuccess: true,
      receipt: { name: 'fake.png', type: 'image/png', data: fakePng },
    },
  });
  assert.equal(badMagic.status, 400);

  const missingReceipt = await payer.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'jazzcash',
      paymentCurrency: 'PKR',
      reportedAmount: 1500,
      referenceId: 'JC-NO-RECEIPT',
      senderName: 'Ali Khan',
      senderAccount: '03001112233',
      recipientEntered: '03311367234',
      paymentDate: '2026-12-24T10:00',
      receiptConfirmedSuccess: true,
    },
  });
  assert.equal(missingReceipt.status, 400);
  assert.equal(missingReceipt.json.code, 'RECEIPT_REQUIRED');

  const previousAdmins = process.env.PLATFORM_ADMIN_EMAILS;
  process.env.PLATFORM_ADMIN_EMAILS = `${previousAdmins},pay-admin@shop.test`;
  const admin = await verifiedUser('pay-admin@shop.test', 'Pay Admin');

  // Underpayment + wrong recipient are auto-flagged and blocked from admin approval.
  const underpaidUser = await verifiedUser('pay-under@shop.test', 'Under Shop');
  await underpaidUser.send('/api/billing/select', { method: 'POST', body: { planId: 'starter' } });
  const underpaid = await underpaidUser.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'jazzcash',
      paymentCurrency: 'PKR',
      reportedAmount: 1000,
      referenceId: 'JC-UNDER-1',
      senderName: 'Bilal',
      senderAccount: '03005556677',
      recipientEntered: '03999999999',
      paymentDate: '2026-12-24T10:05',
      receiptConfirmedSuccess: true,
      receipt: { name: 'receipt.png', type: 'image/png', data: png },
    },
  });
  assert.equal(underpaid.status, 201);
  assert.equal(underpaid.json.request.amountStatus, 'underpayment');
  assert.equal(underpaid.json.request.expectedAmount, 1500);
  assert.equal(underpaid.json.request.flags.includes('underpayment'), true);
  assert.equal(underpaid.json.request.flags.includes('wrong_recipient'), true);

  const approveFlagged = await admin.send(`/api/admin/payment-requests/${underpaid.json.request.id}/approve`, {
    method: 'POST',
    body: { checks: validChecks },
  });
  assert.equal(approveFlagged.status, 409);
  assert.equal(approveFlagged.json.code, 'PAYMENT_FLAGGED');

  // Admin rejects flagged payment -> customer sees reason and can re-submit.
  const rejectFlagged = await admin.send(`/api/admin/payment-requests/${underpaid.json.request.id}/reject`, {
    method: 'POST',
    body: { reason: 'Underpayment and wrong receiver number' },
  });
  assert.equal(rejectFlagged.status, 200);
  const rejectedView = await underpaidUser.send('/api/billing/manual-payment');
  assert.equal(rejectedView.json.request.status, 'rejected');
  assert.equal(rejectedView.json.request.rejectionReason, 'Underpayment and wrong receiver number');
  const stillInactive = await underpaidUser.send('/api/session');
  assert.equal(stillInactive.json.subscription.status, 'pending_payment');

  const resubmit = await underpaidUser.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'jazzcash',
      paymentCurrency: 'PKR',
      reportedAmount: 1500,
      referenceId: 'JC-FIXED-1500',
      senderName: 'Bilal',
      senderAccount: '03005556677',
      recipientEntered: '03311367234',
      paymentDate: '2026-12-24T10:15',
      receiptConfirmedSuccess: true,
      receipt: { name: 'receipt.png', type: 'image/png', data: png },
    },
  });
  assert.equal(resubmit.status, 201);
  assert.equal(resubmit.json.request.status, 'pending');
  assert.equal(resubmit.json.request.amountStatus, 'exact');

  // Valid Easypaisa submission for Starter (PKR 1,500) ignores forged planId/orgId.
  const submitted = await payer.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'easypaisa',
      paymentCurrency: 'PKR',
      reportedAmount: 1500,
      referenceId: 'EP-1001',
      planId: 'business',
      organizationId: 'someone-else',
      senderName: 'Pay Shop Owner',
      senderAccount: '03001234567',
      recipientEntered: '03311367234',
      paymentDate: '2026-12-24T10:10',
      receiptConfirmedSuccess: true,
      receipt: { name: 'receipt.png', type: 'image/png', data: png },
    },
  });
  assert.equal(submitted.status, 201);
  assert.equal(submitted.json.request.status, 'pending');
  assert.equal(submitted.json.request.planId, 'starter');
  assert.equal(submitted.json.request.paymentMethod, 'easypaisa');
  assert.equal(submitted.json.request.expectedAmount, 1500);
  assert.equal(submitted.json.request.reportedAmount, 1500);
  assert.equal(submitted.json.request.amountStatus, 'exact');

  // Submitting does NOT activate the subscription.
  const beforeApprovalSession = await payer.send('/api/session');
  assert.equal(beforeApprovalSession.json.subscription.status, 'pending_payment');

  // Duplicate transaction reference from another workspace is rejected.
  const duplicateRefAttempt = await other.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'jazzcash',
      paymentCurrency: 'PKR',
      reportedAmount: 2000,
      referenceId: 'ep-1001',
      senderName: 'Other User',
      senderAccount: '03009998877',
      recipientEntered: '03311367234',
      paymentDate: '2026-12-24T10:12',
      receiptConfirmedSuccess: true,
      receipt: { name: 'receipt.png', type: 'image/png', data: png },
    },
  });
  assert.equal(duplicateRefAttempt.status, 409);
  assert.equal(duplicateRefAttempt.json.code, 'DUPLICATE_REFERENCE');

  // Duplicate open submission by same workspace is rejected.
  const openDup = await payer.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'easypaisa',
      paymentCurrency: 'PKR',
      reportedAmount: 1500,
      referenceId: 'EP-1002',
      senderName: 'Pay Shop Owner',
      senderAccount: '03001234567',
      recipientEntered: '03311367234',
      paymentDate: '2026-12-24T10:15',
      receiptConfirmedSuccess: true,
      receipt: { name: 'receipt.png', type: 'image/png', data: png },
    },
  });
  assert.equal(openDup.status, 409);
  assert.equal(openDup.json.code, 'PAYMENT_OPEN');

  // Cross-tenant receipt access and customer self-approval are blocked.
  assert.equal((await other.send(`/api/billing/manual-payment/receipt/${submitted.json.request.id}`)).status, 404);
  assert.equal((await payer.send(`/api/admin/payment-requests/${submitted.json.request.id}/approve`, { method: 'POST', body: { checks: validChecks } })).status, 403);
  assert.equal((await admin.send(`/api/admin/payment-requests/${submitted.json.request.id}/approve`, { method: 'POST', body: {} })).status, 400);

  // Admin inspects receipt & approves atomically -> subscription becomes active immediately!
  const receipt = await admin.send(`/api/admin/payment-requests/${submitted.json.request.id}/receipt`);
  assert.equal(receipt.status, 200);
  assert.equal(receipt.json.type, 'image/png');

  const approved = await admin.send(`/api/admin/payment-requests/${submitted.json.request.id}/approve`, {
    method: 'POST',
    body: { checks: validChecks },
  });
  assert.equal(approved.status, 200);
  assert.equal(approved.json.request.status, 'completed');
  assert.equal(approved.json.activated, true);

  // Duplicate approval attempt is rejected (no duplicate activation).
  const duplicateApprove = await admin.send(`/api/admin/payment-requests/${submitted.json.request.id}/approve`, {
    method: 'POST',
    body: { checks: validChecks },
  });
  assert.equal(duplicateApprove.status, 409);
  assert.equal(duplicateApprove.json.code, 'PAYMENT_REVIEWED');

  // Customer Starter plan is now active with exact Starter permissions & PKR billing record.
  const live = await payer.send('/api/session');
  assert.equal(live.json.subscription.status, 'active');
  assert.equal(live.json.subscription.planId, 'starter');
  assert.equal(live.json.entitlements.sales, true);
  assert.equal(live.json.entitlements.purchases, false);
  assert.equal(live.json.entitlements.expenses, false);
  assert.equal((await payer.send('/api/suppliers', { method: 'POST', body: { name: 'Still locked' } })).status, 403);

  const billingHistory = await payer.send('/api/billing');
  assert.equal(billingHistory.json.history.some((h) => h.status === 'succeeded' && h.currency === 'PKR' && h.amountPkr === 1500), true);

  // Growth submission via JazzCash (PKR 2,000) & admin approval unlocks Growth features.
  const growthSub = await other.send('/api/billing/manual-payment', {
    method: 'POST',
    body: {
      paymentMethod: 'jazzcash',
      paymentCurrency: 'PKR',
      reportedAmount: 2000,
      referenceId: 'JC-GROWTH-2000',
      senderName: 'Other User',
      senderAccount: '03009998877',
      recipientEntered: '03311367234',
      paymentDate: '2026-12-24T10:20',
      receiptConfirmedSuccess: true,
      receipt: { name: 'receipt.png', type: 'image/png', data: png },
    },
  });
  assert.equal(growthSub.status, 201);
  assert.equal(growthSub.json.request.expectedAmount, 2000);
  const growthApproved = await admin.send(`/api/admin/payment-requests/${growthSub.json.request.id}/approve`, {
    method: 'POST',
    body: { checks: validChecks },
  });
  assert.equal(growthApproved.status, 200);
  const growthLive = await other.send('/api/session');
  assert.equal(growthLive.json.subscription.status, 'active');
  assert.equal(growthLive.json.subscription.planId, 'growth');
  assert.equal(growthLive.json.entitlements.pos, true);
  assert.equal(growthLive.json.entitlements.suppliers, true);
  assert.equal(growthLive.json.entitlements.multiLocation, false);

  // Verify audit trail recorded activations.
  const auditRow = await server.db.prepare(`SELECT action FROM audit_events WHERE organization_id = ? AND action = 'subscription.activated'`).get(live.json.organization.id);
  assert.equal(auditRow?.action, 'subscription.activated');

  // Verify Business plan PKR 3,000 checkout.
  const biz = await verifiedUser('pay-biz@shop.test', 'Biz Shop');
  await biz.send('/api/billing/select', { method: 'POST', body: { planId: 'business' } });
  const bizCheckout = await biz.send('/api/billing/manual-payment');
  assert.equal(bizCheckout.json.instructions.amountPkr, 3000);

  // Verify Vercel serverless gateway fallback has no API_NOT_CONFIGURED placeholder.
  const gatewaySrc = readFileSync(new URL('../api/gateway.js', import.meta.url), 'utf8');
  assert.equal(gatewaySrc.includes('API_NOT_CONFIGURED'), false);
  assert.match(gatewaySrc, /handleApiRequest/);

  // Verify all 5 Supabase migrations are registered in migrate-pg.js.
  const migrateSrc = readFileSync(new URL('./migrate-pg.js', import.meta.url), 'utf8');
  assert.match(migrateSrc, /20261208000000_init\.sql/);
  assert.match(migrateSrc, /20261214000000_manual_payments\.sql/);
  assert.match(migrateSrc, /20261215000000_payment_verification_security\.sql/);
  assert.match(migrateSrc, /20261215010000_checkout_methods\.sql/);
  assert.match(migrateSrc, /20261223000000_scalability_indexes\.sql/);

  process.env.PLATFORM_ADMIN_EMAILS = previousAdmins;
});
