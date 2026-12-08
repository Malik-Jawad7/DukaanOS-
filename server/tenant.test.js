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
  const guest = client();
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
  server = await startServer({ dbPath: path.join(dir, 'test.sqlite'), port: 0 });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  server.db.close();
  rmSync(dir, { recursive: true, force: true });
});

test('registration stores a password hash and isolates two workspaces', async () => {
  const ownerA = await verifiedUser('a@shop.test', 'Shop A');
  const ownerB = await verifiedUser('b@shop.test', 'Shop B');

  const trial = await ownerA.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  assert.equal(trial.status, 200);
  assert.equal(trial.json.next, 'onboarding');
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

  const hash = server.db.prepare('SELECT password_hash FROM users WHERE email = ?').get('a@shop.test').password_hash;
  assert.equal(hash.startsWith('scrypt$'), true);
  assert.equal(hash.includes('SafePass1'), false);
});

test('a second signup cannot claim another trial for the same email', async () => {
  const again = await client().send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  assert.equal(again.status, 401);

  server.db.exec('PRAGMA foreign_keys = OFF');
  server.db.prepare('DELETE FROM users WHERE email = ?').run('a@shop.test');
  server.db.exec('PRAGMA foreign_keys = ON');

  const owner = await verifiedUser('a@shop.test', 'Shop A Again');
  const trial = await owner.send('/api/billing/select', { method: 'POST', body: { planId: 'trial' } });
  assert.equal(trial.status, 409);
  assert.equal(trial.json.code, 'TRIAL_ALREADY_USED');
});

test('paid plans stay inactive until test confirmation or a signed webhook', async () => {
  const owner = await verifiedUser('paid@shop.test', 'Paid Shop');
  const selected = await owner.send('/api/billing/select', { method: 'POST', body: { planId: 'starter' } });
  assert.equal(selected.status, 200);
  assert.equal(selected.json.payment.status, 'pending');
  assert.equal(selected.json.payment.amountUsd, 30);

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
  const events = server.db.prepare(
    'SELECT COUNT(*) AS n FROM subscription_events WHERE idempotency_key = ?'
  ).get('webhook:evt_1').n;
  assert.equal(events, 1);
});

test('expired trials block new sales and keep the records', async () => {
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
  server.db.prepare(`UPDATE subscriptions SET trial_end = ?, expires_at = ? WHERE organization_id = ?`).run(
    '2020-01-01T00:00:00.000Z',
    '2020-01-01T00:00:00.000Z',
    orgId
  );
  const blocked = await owner.send('/api/sales', {
    method: 'POST',
    body: { items: [{ productId: product.json.products[0].id, qty: 1 }], status: 'Paid' },
  });
  assert.equal(blocked.status, 403);
  const workspace = await owner.send('/api/workspace');
  assert.equal(workspace.json.accessMode, 'readonly');
  assert.equal(workspace.json.products.length, 1);
  assert.equal(workspace.json.subscription.status, 'expired');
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
  ];
  for (const table of tables) {
    assert.match(sqlite, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`));
    assert.match(postgres, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`, 'i'));
    assert.match(postgres, new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`, 'i'));
    assert.match(postgres, new RegExp(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`, 'i'));
  }
  assert.equal(postgres.includes('service_role'), false);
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
  const guest = client();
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
  delete process.env.APP_ORIGINS;
});
