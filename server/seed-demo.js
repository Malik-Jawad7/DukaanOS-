import { randomUUID } from 'node:crypto';
import { openDatabase } from './db.js';
import { hashPassword, initials, nowIso } from './security.js';
import { INITIAL_CUSTOMERS, INITIAL_EXPENSES, INITIAL_PRODUCTS, INITIAL_PURCHASES, INITIAL_SALES, INITIAL_SUPPLIERS } from '../src/data/mockData.js';
import { INITIAL_PAYMENTS } from '../src/data/paymentMockData.js';

const email = (process.env.DEMO_OWNER_EMAIL || '').trim().toLowerCase();
const password = process.env.DEMO_OWNER_PASSWORD || '';

if (!email || !password) {
  console.error('Set DEMO_OWNER_EMAIL and DEMO_OWNER_PASSWORD. This command is not run automatically.');
  process.exit(1);
}

// The labelled sample stays on the local SQLite file. DATABASE_URL is for the API and db:migrate.
const db = await openDatabase(undefined, { driver: 'sqlite' });
if (await db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
  console.error('That email already has an account. Refusing to overwrite it.');
  process.exit(1);
}

const passwordHash = await hashPassword(password);
const userId = randomUUID();
const orgId = randomUUID();
const ts = nowIso();

await db.exec('BEGIN');
await db.prepare(
  `INSERT INTO users (id, full_name, email, password_hash, email_verified_at, signup_draft, created_at, updated_at)
   VALUES (?, 'Sample Owner', ?, ?, ?, ?, ?, ?)`
).run(userId, email, passwordHash, ts, JSON.stringify({ businessName: 'Sample Mart', businessType: 'Retail', country: 'Pakistan' }), ts, ts);
await db.prepare(
  `INSERT INTO profiles (user_id, full_name, avatar_initials, created_at, updated_at) VALUES (?, 'Sample Owner', ?, ?, ?)`
).run(userId, initials('Sample Owner'), ts, ts);
await db.prepare(
  `INSERT INTO organizations (
    id, name, business_type, address, country, currency, phone, financial_year, language,
    tax_rate, location, status, owner_user_id, is_demo, onboarding_completed, created_at, updated_at
  ) VALUES (?, 'Sample Mart (Sample workspace)', 'Retail', 'Sample address', 'Pakistan', 'PKR', '+92 300 0000000', 'July', 'en', 17, 'Lahore', 'active', ?, 1, 1, ?, ?)`
).run(orgId, userId, ts, ts);
await db.prepare(
  `INSERT INTO organization_members (id, organization_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)`
).run(randomUUID(), orgId, userId, ts);
await db.prepare(`INSERT INTO business_settings (organization_id, locations_json, updated_at) VALUES (?, '[]', ?)`).run(orgId, ts);
await db.prepare(
  `INSERT INTO subscriptions (
    id, organization_id, plan_id, status, billing_start, next_billing_date, expires_at,
    payment_status, renewal_status, provider, created_at, updated_at
  ) VALUES (?, ?, 'business', 'active', ?, ?, ?, 'sample', 'sample', 'sample', ?, ?)`
).run(randomUUID(), orgId, ts, '2099-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z', ts, ts);

const insertProduct = db.prepare(
  `INSERT INTO products (id, organization_id, name, category, sku, barcode, purchase_price, selling_price, unit, status, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const insertInventory = db.prepare(
  `INSERT INTO inventory (id, organization_id, product_id, stock, min_stock, sold_units, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
);
for (const product of INITIAL_PRODUCTS) {
  await insertProduct.run(product.id, orgId, product.name, product.category, product.sku, product.barcode, product.purchasePrice, product.sellingPrice, product.unit, product.status, ts, ts);
  await insertInventory.run(randomUUID(), orgId, product.id, product.stock, product.minStock, product.soldUnits, ts);
}

const insertCustomer = db.prepare(
  `INSERT INTO customers (
    id, organization_id, name, contact_name, phone, email, city, address, total_purchases, outstanding_balance,
    credit_limit, orders_count, last_order_date, segment, notes, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
for (const customer of INITIAL_CUSTOMERS) {
  await insertCustomer.run(customer.id, orgId, customer.name, customer.contactName, customer.phone, customer.email, customer.city, customer.address, customer.totalPurchases, customer.outstandingBalance, customer.creditLimit, customer.ordersCount, customer.lastOrderDate, customer.segment, customer.notes, ts);
}

const insertSupplier = db.prepare(
  `INSERT INTO suppliers (
    id, organization_id, name, contact_person, phone, email, city, category, total_supplied, outstanding_payable,
    lead_time_days, payment_terms, last_purchase_date, rating, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
for (const supplier of INITIAL_SUPPLIERS) {
  await insertSupplier.run(supplier.id, orgId, supplier.name, supplier.contactPerson, supplier.phone, supplier.email, supplier.city, supplier.category, supplier.totalSupplied, supplier.outstandingPayable, supplier.leadTimeDays, supplier.paymentTerms, supplier.lastPurchaseDate, supplier.rating, ts);
}

const insertSale = db.prepare(
  `INSERT INTO sales (id, organization_id, date, customer_id, customer_name, items_json, discount, tax_rate, payment_method, status, subtotal, tax_amount, total, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)`
);
for (const sale of INITIAL_SALES) {
  await insertSale.run(sale.id, orgId, sale.date, sale.customerId, sale.customerName, JSON.stringify(sale.items), sale.discount, sale.taxRate, sale.paymentMethod, sale.status, ts);
}

const insertPurchase = db.prepare(
  `INSERT INTO purchases (id, organization_id, date, supplier_id, supplier_name, items_json, total_cost, payment_status, notes, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
for (const purchase of INITIAL_PURCHASES) {
  await insertPurchase.run(purchase.id, orgId, purchase.date, purchase.supplierId, purchase.supplierName, JSON.stringify(purchase.items), purchase.totalCost, purchase.paymentStatus, purchase.notes, ts);
}

const insertExpense = db.prepare(
  `INSERT INTO expenses (id, organization_id, date, category, title, vendor, payment_method, amount, status, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
for (const expense of INITIAL_EXPENSES) {
  await insertExpense.run(expense.id, orgId, expense.date, expense.category, expense.title, expense.vendor, expense.paymentMethod, expense.amount, expense.status, ts);
}

const insertPayment = db.prepare(
  `INSERT INTO payments (
    id, organization_id, direction, party_type, party_id, party_name, party_contact, linked_doc_id,
    transaction_amount, amount_received, amount_paid, payment_method, channel_details, reference_id,
    date, time, status, notes, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
for (const payment of INITIAL_PAYMENTS) {
  await insertPayment.run(
    payment.id, orgId, payment.direction, payment.partyType, payment.partyId, payment.partyName, payment.partyContact,
    payment.linkedDocId, payment.transactionAmount, payment.amountReceived, payment.amountPaid, payment.paymentMethod,
    payment.channelDetails, payment.referenceId, payment.date, payment.time, payment.status, payment.notes, ts
  );
}

await db.exec('COMMIT');
db.close();
console.log(`Sample workspace created for ${email}. Sign in after verifying is unnecessary: this operator seed is already verified and labelled Sample workspace.`);
