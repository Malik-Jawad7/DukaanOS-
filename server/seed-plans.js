import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openDatabase } from './db.js';
import { addDays, addMonths, hashPassword, initials, nowIso } from './security.js';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to create development test accounts in production.');
  process.exit(1);
}

const ACCOUNTS = [
  { email: 'free@dukaanos.test', name: 'Amina Trial', plan: 'trial', business: 'Trial Mart', city: 'Lahore', cash: 0, receivable: 0, payable: 0 },
  { email: 'starter@dukaanos.test', name: 'Bilal Starter', plan: 'starter', business: 'Starter Mart', city: 'Karachi', cash: 15000, receivable: 800, payable: 1500 },
  { email: 'growth@dukaanos.test', name: 'Hira Growth', plan: 'growth', business: 'Growth Mart', city: 'Islamabad', cash: 48000, receivable: 2400, payable: 3200 },
  { email: 'business@dukaanos.test', name: 'Omar Business', plan: 'business', business: 'Business Mart', city: 'Faisalabad', cash: 120000, receivable: 9000, payable: 8000 },
];

function makePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = randomBytes(18);
  let body = '';
  for (const byte of bytes) body += alphabet[byte % alphabet.length];
  return `Dk${body}7`;
}

const credPath = path.resolve(process.cwd(), 'server', 'data', 'test-accounts.local.txt');
mkdirSync(path.dirname(credPath), { recursive: true });
const known = new Map();
try {
  for (const line of readFileSync(credPath, 'utf8').split('\n')) {
    const match = line.match(/^([^\s]+@[^\s]+)\s+password:\s+(\S+)/i);
    if (match) known.set(match[1].toLowerCase(), match[2]);
  }
} catch {
  // First run has no credential file yet.
}

// Sample accounts stay on the local SQLite file. DATABASE_URL is for the API and db:migrate.
const db = await openDatabase(undefined, { driver: 'sqlite' });
const ts = nowIso();
const lines = [
  'DukaanOS development test accounts',
  'Local only. This file is gitignored. Do not create these accounts in production.',
  'These addresses are test identities, not real inboxes.',
  `Written ${ts}`,
  '',
];

for (const account of ACCOUNTS) {
  const existing = await db.prepare('SELECT id FROM users WHERE email = ?').get(account.email);
  if (existing) {
    const password = known.get(account.email) || '(already created; password was not stored in this file)';
    lines.push(`${account.email}  password: ${password}`);
    lines.push(`Plan: ${account.plan}  Workspace: ${account.business}  Status: unchanged`);
    lines.push('');
    continue;
  }

  const password = makePassword();
  const passwordHash = await hashPassword(password);
  const userId = randomUUID();
  const orgId = randomUUID();
  const productId = randomUUID();
  const customerId = randomUUID();
  const supplierId = randomUUID();
  const trialEnd = addDays(ts, 7);
  const nextBill = addMonths(ts, 1);

  await db.exec('BEGIN');
  await db.prepare(
    `INSERT INTO users (id, full_name, email, password_hash, email_verified_at, signup_draft, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(userId, account.name, account.email, passwordHash, ts, JSON.stringify({ businessName: account.business, businessType: 'Retail shop', country: 'Pakistan' }), ts, ts);
  await db.prepare(
    `INSERT INTO profiles (user_id, full_name, avatar_initials, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`
  ).run(userId, account.name, initials(account.name), ts, ts);
  await db.prepare(
    `INSERT INTO organizations (
      id, name, business_type, address, country, currency, phone, financial_year, language,
      tax_rate, location, cash_balance, status, owner_user_id, is_demo, onboarding_completed, created_at, updated_at
    ) VALUES (?, ?, 'Retail shop', ?, 'Pakistan', 'PKR', '+92 300 0000000', 'July', 'en', 0, ?, ?, 'active', ?, 1, 1, ?, ?)`
  ).run(orgId, account.business, `12 ${account.city} Road`, account.city, account.cash, userId, ts, ts);
  await db.prepare(
    `INSERT INTO organization_members (id, organization_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)`
  ).run(randomUUID(), orgId, userId, ts);
  await db.prepare(`INSERT INTO business_settings (organization_id, locations_json, updated_at) VALUES (?, '[]', ?)`).run(orgId, ts);

  if (account.plan === 'trial') {
    await db.prepare(
      `INSERT INTO subscriptions (
        id, organization_id, plan_id, status, trial_start, trial_end, expires_at,
        payment_status, renewal_status, provider, created_at, updated_at
      ) VALUES (?, ?, 'trial', 'trialing', ?, ?, ?, 'not_required', 'trial', 'development-seed', ?, ?)`
    ).run(randomUUID(), orgId, ts, trialEnd, trialEnd, ts, ts);
    await db.prepare(
      `INSERT INTO trial_claims (email, user_id, organization_id, claimed_at) VALUES (?, ?, ?, ?)`
    ).run(account.email, userId, orgId, ts);
  } else {
    await db.prepare(
      `INSERT INTO subscriptions (
        id, organization_id, plan_id, status, billing_start, next_billing_date, expires_at,
        payment_status, renewal_status, provider, created_at, updated_at
      ) VALUES (?, ?, ?, 'active', ?, ?, ?, 'development', 'active', 'development-seed', ?, ?)`
    ).run(randomUUID(), orgId, account.plan, ts, nextBill, nextBill, ts, ts);
  }

  await db.prepare(
    `INSERT INTO products (id, organization_id, name, category, sku, barcode, purchase_price, selling_price, unit, status, created_at, updated_at)
     VALUES (?, ?, ?, 'Grocery', ?, ?, 80, 120, 'Bag', 'Active', ?, ?)`
  ).run(productId, orgId, `${account.business} Rice`, `${account.plan}-rice`, `${account.plan}-bc`, ts, ts);
  await db.prepare(
    `INSERT INTO inventory (id, organization_id, product_id, stock, min_stock, sold_units, updated_at) VALUES (?, ?, ?, 24, 4, 0, ?)`
  ).run(randomUUID(), orgId, productId, ts);
  await db.prepare(
    `INSERT INTO customers (
      id, organization_id, name, contact_name, phone, city, outstanding_balance, credit_limit, segment, created_at
    ) VALUES (?, ?, ?, ?, '+92 321 1000001', ?, ?, 20000, 'Retail', ?)`
  ).run(customerId, orgId, `${account.business} Customer`, account.name, account.city, account.receivable, ts);

  if (account.plan !== 'trial') {
    await db.prepare(
      `INSERT INTO suppliers (
        id, organization_id, name, contact_person, phone, city, category, outstanding_payable, payment_terms, created_at
      ) VALUES (?, ?, ?, ?, '+92 321 2000002', ?, 'Grocery', ?, 'Net-15', ?)`
    ).run(supplierId, orgId, `${account.business} Supplier`, account.name, account.city, account.payable, ts);
    await db.prepare(
      `INSERT INTO payments (
        id, organization_id, direction, party_type, party_id, party_name, transaction_amount,
        amount_received, amount_paid, payment_method, reference_id, date, status, notes, created_at
      ) VALUES (?, ?, 'received', 'customer', ?, ?, 500, 0, 0, 'JazzCash', ?, ?, 'Pending', 'Receipt is not attached. Status stays pending until you mark it completed.', ?)`
    ).run(`pay-${account.plan}`, orgId, customerId, `${account.business} Customer`, `REF-${account.plan.toUpperCase()}`, ts.slice(0, 10), ts);
  }
  await db.exec('COMMIT');

  lines.push(`${account.email}  password: ${password}`);
  lines.push(`Plan: ${account.plan}  Workspace: ${account.business}`);
  lines.push('');
}

writeFileSync(credPath, `${lines.join('\n')}\n`, 'utf8');
db.close();
console.log(`Development accounts are ready. Credentials: ${credPath}`);
