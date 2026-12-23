import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDatabase } from './db.js';
import {
  adminEvents,
  adminOrganizations,
  adminOverview,
  adminUpdatePlan,
  adminUsers,
  applyWebhook,
  billingSummary,
  cancelSubscription,
  changePassword,
  changePlan,
  completeOnboarding,
  confirmTestPayment,
  createBusinessPayment,
  createCustomer,
  createExpense,
  createPurchase,
  createSale,
  createSupplier,
  dashboardSummary,
  describePayments,
  inviteMember,
  listCustomersPage,
  listExpensesPage,
  listPaymentsPage,
  listProductsPage,
  listPublicPlans,
  listPurchasesPage,
  listSalesPage,
  listSuppliersPage,
  loginUser,
  logoutUser,
  readAuth,
  receivePurchase,
  refreshSession,
  registerUser,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  returnPurchase,
  returnSale,
  saveContact,
  adjustInventory,
  stockMovements,
  expireOwnTestSubscription,
  findByBarcode,
  listAudit,
  listBranches,
  listWarehouses,
  createBranch,
  createWarehouse,
  transferStock,
  saveProduct,
  selectPlan,
  setOrganizationSuspended,
  switchOrganization,
  updateAccount,
  updateBusinessSettings,
  updatePaymentStatus,
  updateSaleStatus,
  verifyEmail,
  workspaceBundle,
} from './domain.js';
import { HttpError, appOrigin } from './security.js';
import {
  adminReceipt,
  approveManualPayment,
  flagManualPayment,
  getPaymentSettings,
  listManualPayments,
  manualPaymentView,
  notifyPaymentAvailability,
  ownReceipt,
  rejectManualPayment,
  resendManualOtp,
  submitManualPayment,
  updatePaymentSettings,
  verifyManualOtp,
} from './manual-payments.js';

const COOKIE = 'dukaanos_session';

function send(res, status, body) {
  const payload = JSON.stringify(body);
  // writeHead replaces the header map. Keep the session cookie that login just set.
  const setCookie = res.getHeader('Set-Cookie');
  res.writeHead(status, {
    ...(res.dukaanosCors || {}),
    ...(setCookie ? { 'Set-Cookie': setCookie } : {}),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return '';
}

function setSessionCookie(res, token, req) {
  const maxAge = token ? 14 * 24 * 3600 : 0;
  // A browser on the Vercel site calling an API on another host will not store a Lax cookie.
  // SameSite=None requires Secure. Partitioned keeps that cookie tied to the
  // Vercel site after browsers block unpartitioned cross-site cookies.
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  const isHttps = process.env.NODE_ENV === 'production'
    || String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'
    || String(req?.headers?.origin || '').startsWith('https:');
  let crossSite = false;
  try {
    const originHost = new URL(req?.headers?.origin || '').host;
    crossSite = Boolean(originHost) && Boolean(host) && originHost !== host && String(req.headers.origin).startsWith('https:');
  } catch {
    crossSite = false;
  }
  const sameSite = crossSite
    ? '; Secure; SameSite=None; Partitioned'
    : `; SameSite=Lax${isHttps ? '; Secure' : ''}`;
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${encodeURIComponent(token || '')}; HttpOnly; Path=/; Max-Age=${maxAge}${sameSite}`
  );
}

function readBody(req) {
  if (typeof req.rawBody === 'string') return Promise.resolve(req.rawBody);
  if (Buffer.isBuffer(req.rawBody)) return Promise.resolve(req.rawBody.toString('utf8'));
  if (req.body != null && req.readableEnded) {
    if (typeof req.body === 'string') return Promise.resolve(req.body);
    if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
    return Promise.resolve(JSON.stringify(req.body));
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 2_200_000) {
        reject(new HttpError(413, 'Request is too large.', 'TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const hits = new Map();
let lastHitSweep = Date.now();

function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  if (now - lastHitSweep > 5 * 60 * 1000 || hits.size > 10_000) {
    lastHitSweep = now;
    for (const [k, times] of hits.entries()) {
      const alive = times.filter((time) => now - time < windowMs);
      if (alive.length) hits.set(k, alive);
      else hits.delete(k);
    }
  }
  const recent = (hits.get(key) || []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  // Same-origin requests on Vercel preview/production domains always match host.
  try {
    const originHost = new URL(origin).host;
    const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
    if (host && originHost === host) return true;
  } catch {
    return false;
  }
  const allowed = new Set([
    appOrigin(),
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    ...String(process.env.APP_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean),
  ]);
  return allowed.has(origin);
}

function corsHeaders(req) {
  const origin = req.headers.origin;
  if (!origin || !originAllowed(req)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type, X-Dukaanos-Signature',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  };
}

async function requireUser(db, token) {
  const auth = await readAuth(db, token);
  if (!auth) throw new HttpError(401, 'Sign in required.', 'UNAUTHENTICATED');
  return auth;
}

function match(method, pattern, req) {
  if (req.method !== method) return null;
  const keys = [];
  const expression = new RegExp(`^${pattern.replace(/:([A-Za-z]+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  })}$`);
  const found = req.pathname.match(expression);
  if (!found) return null;
  const params = {};
  keys.forEach((key, index) => {
    params[key] = decodeURIComponent(found[index + 1]);
  });
  return params;
}

async function route(req, res, db, rawBody) {
  const token = readCookie(req, COOKIE);
  const body = rawBody ? JSON.parse(rawBody || '{}') : {};
  const ip = req.socket.remoteAddress || 'local';
  const loose = process.env.NODE_ENV === 'test' ? 100 : 8;

  let params = match('GET', '/api/health/live', req);
  if (params) return send(res, 200, { ok: true, service: 'dukaanos-api' });

  params = match('GET', '/api/health/ready', req);
  if (params) {
    try {
      await db.prepare('SELECT 1 AS ok').get();
    } catch {
      return send(res, 503, { ok: false, service: 'dukaanos-api', code: 'NOT_READY' });
    }
    return send(res, 200, { ok: true, service: 'dukaanos-api', persistence: db.driver });
  }

  params = match('GET', '/api/health', req);
  if (params) {
    return send(res, 200, {
      ok: true,
      service: 'dukaanos-api',
      persistence: db.driver,
      payments: describePayments(),
    });
  }

  params = match('GET', '/api/plans', req);
  if (params) return send(res, 200, { plans: await listPublicPlans(db), payments: describePayments() });

  params = match('POST', '/api/contact', req);
  if (params) {
    if (!rateLimit(`contact:${ip}`, loose, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many messages. Try again later.', 'RATE_LIMIT');
    }
    return send(res, 201, await saveContact(db, body));
  }

  params = match('POST', '/api/auth/register', req);
  if (params) {
    if (!rateLimit(`register:${ip}`, loose, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many registration attempts. Try again later.', 'RATE_LIMIT');
    }
    const created = await registerUser(db, body);
    // Registration must not keep whatever account this browser was already using.
    if (token) await logoutUser(db, token);
    setSessionCookie(res, '', req);
    return send(res, 201, created);
  }

  params = match('POST', '/api/auth/verify', req) || match('POST', '/api/auth/verify-email', req);
  if (params) {
    const verified = await verifyEmail(db, body.token);
    if (token) await logoutUser(db, token);
    setSessionCookie(res, '', req);
    return send(res, 200, verified);
  }

  params = match('POST', '/api/auth/resend', req);
  if (params) return send(res, 200, await resendVerification(db, body.email));

  params = match('POST', '/api/auth/login', req);
  if (params) {
    if (!rateLimit(`login:${ip}`, loose, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many sign-in attempts. Try again later.', 'RATE_LIMIT');
    }
    const result = await loginUser(db, body.email, body.password);
    if (token) await logoutUser(db, token);
    setSessionCookie(res, result.token, req);
    return send(res, 200, result.view);
  }

  params = match('POST', '/api/auth/refresh', req);
  if (params) {
    const refreshed = await refreshSession(db, token);
    setSessionCookie(res, refreshed.token, req);
    return send(res, 200, refreshed.view);
  }

  params = match('GET', '/api/auth/me', req);
  if (params) {
    const auth = await readAuth(db, token);
    if (!auth) throw new HttpError(401, 'Sign in required.', 'UNAUTHENTICATED');
    return send(res, 200, auth.view);
  }

  params = match('POST', '/api/auth/logout', req);
  if (params) {
    await logoutUser(db, token);
    setSessionCookie(res, '', req);
    return send(res, 200, { ok: true });
  }

  params = match('POST', '/api/auth/forgot', req);
  if (params) {
    if (!rateLimit(`forgot:${ip}`, loose, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many reset requests. Try again later.', 'RATE_LIMIT');
    }
    return send(res, 200, await requestPasswordReset(db, body.email));
  }

  params = match('POST', '/api/auth/reset', req);
  if (params) return send(res, 200, await resetPassword(db, body.token, body.password));

  params = match('GET', '/api/session', req);
  if (params) {
    const auth = await readAuth(db, token);
    return send(res, 200, auth ? auth.view : { user: null, payments: describePayments() });
  }

  params = match('POST', '/api/billing/webhook', req);
  if (params) return send(res, 200, await applyWebhook(db, rawBody, req.headers['x-dukaanos-signature']));

  const auth = await requireUser(db, token);

  params = match('PATCH', '/api/account', req);
  if (params) return send(res, 200, { user: await updateAccount(db, auth.user, body) });

  params = match('POST', '/api/account/password', req);
  if (params) return send(res, 200, await changePassword(db, auth.user, body.currentPassword, body.nextPassword));

  params = match('POST', '/api/billing/select', req);
  if (params) return send(res, 200, await selectPlan(db, auth.user, auth.session, body.planId));

  params = match('POST', '/api/billing/test-confirm', req);
  if (params) {
    return send(res, 200, await confirmTestPayment(db, auth.user, auth.session, body.paymentId, body.acknowledgement));
  }

  params = match('POST', '/api/billing/change', req);
  if (params) return send(res, 200, await changePlan(db, auth.user, auth.session, body.planId));

  params = match('POST', '/api/billing/cancel', req);
  if (params) return send(res, 200, await cancelSubscription(db, auth.user, auth.session));

  params = match('GET', '/api/billing', req);
  if (params) return send(res, 200, await billingSummary(db, auth.user, auth.session));

  params = match('GET', '/api/billing/manual-payment', req);
  if (params) return send(res, 200, await manualPaymentView(db, auth.user, auth.session));

  params = match('POST', '/api/billing/manual-payment', req);
  if (params) {
    if (!rateLimit(`manual-pay:${auth.user.id}`, loose * 2, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many payment submissions. Try again later.', 'RATE_LIMIT');
    }
    return send(res, 201, await submitManualPayment(db, auth.user, auth.session, body));
  }

  params = match('POST', '/api/billing/manual-payment/otp', req);
  if (params) {
    if (!rateLimit(`manual-otp:${auth.user.id}`, loose * 3, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many code attempts. Try again later.', 'RATE_LIMIT');
    }
    return send(res, 200, await verifyManualOtp(db, auth.user, auth.session, body.code));
  }

  params = match('POST', '/api/billing/manual-payment/resend', req);
  if (params) return send(res, 200, await resendManualOtp(db, auth.user, auth.session));

  params = match('POST', '/api/billing/manual-payment/notify', req);
  if (params) return send(res, 200, await notifyPaymentAvailability(db, auth.user, auth.session));

  params = match('GET', '/api/billing/manual-payment/receipt/:id', req);
  if (params) return send(res, 200, await ownReceipt(db, auth.user, auth.session, params.id));

  params = match('POST', '/api/onboarding', req);
  if (params) return send(res, 200, await completeOnboarding(db, auth.user, auth.session, body));

  params = match('GET', '/api/workspace', req);
  if (params) return send(res, 200, await workspaceBundle(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/dashboard/summary', req);
  if (params) return send(res, 200, await dashboardSummary(db, auth.user, auth.session, { date: req.query?.get('date') || '' }));

  params = match('GET', '/api/products', req);
  if (params) return send(res, 200, await listProductsPage(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/customers', req);
  if (params) return send(res, 200, await listCustomersPage(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/suppliers', req);
  if (params) return send(res, 200, await listSuppliersPage(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/sales', req);
  if (params) return send(res, 200, await listSalesPage(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/purchases', req);
  if (params) return send(res, 200, await listPurchasesPage(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/expenses', req);
  if (params) return send(res, 200, await listExpensesPage(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/payments', req);
  if (params) return send(res, 200, await listPaymentsPage(db, auth.user, auth.session, req.query));

  params = match('POST', '/api/session/organization', req);
  if (params) return send(res, 200, await switchOrganization(db, auth.user, auth.session, body.organizationId));

  params = match('POST', '/api/inventory/adjust', req);
  if (params) return send(res, 200, await adjustInventory(db, auth.user, auth.session, body));

  params = match('POST', '/api/dev/expire-subscription', req);
  if (params) return send(res, 200, await expireOwnTestSubscription(db, auth.user, auth.session));

  params = match('POST', '/api/products', req);
  if (params) return send(res, 201, await saveProduct(db, auth.user, auth.session, body));

  params = match('PATCH', '/api/products/:id', req);
  if (params) return send(res, 200, await saveProduct(db, auth.user, auth.session, { ...body, id: params.id }));

  params = match('POST', '/api/customers', req);
  if (params) return send(res, 201, await createCustomer(db, auth.user, auth.session, body));

  params = match('GET', '/api/customers/:id', req);
  if (params) {
    const bundle = await workspaceBundle(db, auth.user, auth.session);
    const customer = bundle.customers.find((item) => item.id === params.id);
    if (!customer) throw new HttpError(404, 'Customer not found.', 'NOT_FOUND');
    return send(res, 200, { customer });
  }

  params = match('POST', '/api/suppliers', req);
  if (params) return send(res, 201, await createSupplier(db, auth.user, auth.session, body));

  params = match('POST', '/api/sales', req);
  if (params) {
    return send(res, 201, await createSale(db, auth.user, auth.session, { ...body, idempotencyKey: req.headers['idempotency-key'] }));
  }

  params = match('POST', '/api/sales/:id/return', req);
  if (params) return send(res, 200, await returnSale(db, auth.user, auth.session, params.id, body));

  params = match('PATCH', '/api/sales/:id', req);
  if (params) return send(res, 200, await updateSaleStatus(db, auth.user, auth.session, params.id, body.status));

  params = match('POST', '/api/purchases', req);
  if (params) {
    return send(res, 201, await createPurchase(db, auth.user, auth.session, { ...body, idempotencyKey: req.headers['idempotency-key'] }));
  }

  params = match('POST', '/api/purchases/:id/receive', req);
  if (params) return send(res, 200, await receivePurchase(db, auth.user, auth.session, params.id));

  params = match('POST', '/api/purchases/:id/return', req);
  if (params) return send(res, 200, await returnPurchase(db, auth.user, auth.session, params.id, body));

  params = match('GET', '/api/inventory/movements', req);
  if (params) return send(res, 200, await stockMovements(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/warehouses', req);
  if (params) return send(res, 200, await listWarehouses(db, auth.user, auth.session));

  params = match('POST', '/api/warehouses', req);
  if (params) return send(res, 201, await createWarehouse(db, auth.user, auth.session, body));

  params = match('POST', '/api/inventory/transfers', req);
  if (params) return send(res, 201, await transferStock(db, auth.user, auth.session, body));

  params = match('GET', '/api/branches', req);
  if (params) return send(res, 200, await listBranches(db, auth.user, auth.session));

  params = match('POST', '/api/branches', req);
  if (params) return send(res, 201, await createBranch(db, auth.user, auth.session, body));

  params = match('GET', '/api/audit', req);
  if (params) return send(res, 200, await listAudit(db, auth.user, auth.session, req.query));

  params = match('GET', '/api/products/barcode/:code', req);
  if (params) return send(res, 200, await findByBarcode(db, auth.user, auth.session, params.code));

  params = match('POST', '/api/expenses', req);
  if (params) return send(res, 201, await createExpense(db, auth.user, auth.session, body));

  params = match('POST', '/api/payments', req);
  if (params) return send(res, 201, await createBusinessPayment(db, auth.user, auth.session, body));

  params = match('PATCH', '/api/payments/:id', req);
  if (params) return send(res, 200, await updatePaymentStatus(db, auth.user, auth.session, params.id, body.status));

  params = match('PATCH', '/api/settings', req);
  if (params) return send(res, 200, await updateBusinessSettings(db, auth.user, auth.session, body));

  params = match('POST', '/api/members', req);
  if (params) return send(res, 201, await inviteMember(db, auth.user, auth.session, body));

  params = match('GET', '/api/admin/overview', req);
  if (params) return send(res, 200, await adminOverview(db, auth.user));

  params = match('GET', '/api/admin/organizations', req);
  if (params) return send(res, 200, { organizations: await adminOrganizations(db, auth.user, req.query) });

  params = match('GET', '/api/admin/users', req);
  if (params) return send(res, 200, { users: await adminUsers(db, auth.user, req.query) });

  params = match('GET', '/api/admin/events', req);
  if (params) return send(res, 200, { events: await adminEvents(db, auth.user, req.query) });

  params = match('POST', '/api/admin/organizations/:id/suspend', req);
  if (params) return send(res, 200, await setOrganizationSuspended(db, auth.user, params.id, true));

  params = match('POST', '/api/admin/organizations/:id/unsuspend', req);
  if (params) return send(res, 200, await setOrganizationSuspended(db, auth.user, params.id, false));

  params = match('PATCH', '/api/admin/plans/:id', req);
  if (params) return send(res, 200, { plan: await adminUpdatePlan(db, auth.user, params.id, body) });

  params = match('GET', '/api/admin/payment-settings', req);
  if (params) return send(res, 200, await getPaymentSettings(db, auth.user));

  params = match('PATCH', '/api/admin/payment-settings', req);
  if (params) return send(res, 200, await updatePaymentSettings(db, auth.user, body));

  params = match('GET', '/api/admin/payment-requests', req);
  if (params) return send(res, 200, await listManualPayments(db, auth.user));

  params = match('POST', '/api/admin/payment-requests/:id/flags', req);
  if (params) return send(res, 200, await flagManualPayment(db, auth.user, params.id, body));

  params = match('POST', '/api/admin/payment-requests/:id/approve', req);
  if (params) return send(res, 200, await approveManualPayment(db, auth.user, params.id, body));

  params = match('POST', '/api/admin/payment-requests/:id/reject', req);
  if (params) return send(res, 200, await rejectManualPayment(db, auth.user, params.id, body));

  params = match('GET', '/api/admin/payment-requests/:id/receipt', req);
  if (params) return send(res, 200, await adminReceipt(db, auth.user, params.id));

  throw new HttpError(404, 'Not found.', 'NOT_FOUND');
}

export async function handleApiRequest(req, res, db, options = {}) {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    req.pathname = (options.pathname || url.pathname).replace(/\/$/, '') || '/';
    req.query = options.query || url.searchParams;
    const webhook = req.pathname === '/api/billing/webhook';
    if (!webhook && req.headers.origin && !originAllowed(req)) {
      send(res, 403, { error: 'This origin is not allowed.', code: 'BAD_ORIGIN' });
      return;
    }
    res.dukaanosCors = webhook ? {} : corsHeaders(req);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...res.dukaanosCors,
        'Access-Control-Max-Age': '600',
      });
      res.end();
      return;
    }
    const rawBody = ['GET', 'HEAD'].includes(req.method)
      ? ''
      : (options.rawBody != null ? options.rawBody : await readBody(req));
    await route(req, res, db, rawBody);
  } catch (error) {
    if (error instanceof SyntaxError) {
      send(res, 400, { error: 'Invalid JSON.', code: 'BAD_JSON' });
      return;
    }
    if (error instanceof HttpError) {
      send(res, error.status, { error: error.message, code: error.code });
      return;
    }
    console.error(error);
    if (!res.headersSent) send(res, 500, { error: 'Something went wrong.', code: 'SERVER_ERROR' });
  }
}

export function createServer(db) {
  return http.createServer((req, res) => handleApiRequest(req, res, db));
}

export async function startServer({ dbPath, port = 8787, host = '127.0.0.1', databaseUrl } = {}) {
  // An explicit file stays on SQLite, including the temporary files used by tests.
  // DATABASE_URL applies only when the process is started without a file path.
  const selectedUrl = databaseUrl || (dbPath ? '' : process.env.DATABASE_URL || '');
  const db = selectedUrl
    ? await openDatabase(undefined, { databaseUrl: selectedUrl })
    : await openDatabase(dbPath);
  const server = createServer(db);
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      resolve(Object.assign(server, { db }));
    });
  });
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  startServer({ port, host }).then((server) => {
    const address = server.address();
    console.log(`DukaanOS API listening on http://${host}:${address.port}`);
  }).catch((error) => {
    console.error(error?.message || error);
    process.exit(1);
  });
}
