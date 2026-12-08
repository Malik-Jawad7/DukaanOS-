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
  describePayments,
  inviteMember,
  listPublicPlans,
  loginUser,
  logoutUser,
  readAuth,
  registerUser,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  saveContact,
  adjustInventory,
  expireOwnTestSubscription,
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

const COOKIE = 'dukaanos_session';

function send(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    ...(res.dukaanosCors || {}),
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
  // SameSite=None requires Secure, so it is used only for an https cross-site origin.
  let crossSite = false;
  try {
    const originHost = new URL(req?.headers?.origin || '').host;
    const host = req?.headers?.host || '';
    crossSite = Boolean(originHost) && originHost !== host && String(req.headers.origin).startsWith('https:');
  } catch {
    crossSite = false;
  }
  const sameSite = crossSite ? '; Secure; SameSite=None' : `; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${encodeURIComponent(token || '')}; HttpOnly; Path=/; Max-Age=${maxAge}${sameSite}`
  );
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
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

function rateLimit(key, limit, windowMs) {
  const now = Date.now();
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

function requireUser(db, token) {
  const auth = readAuth(db, token);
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

  let params = match('GET', '/api/health', req);
  if (params) {
    return send(res, 200, {
      ok: true,
      service: 'dukaanos-api',
      persistence: 'sqlite',
      payments: describePayments(),
    });
  }

  params = match('GET', '/api/plans', req);
  if (params) return send(res, 200, { plans: listPublicPlans(db), payments: describePayments() });

  params = match('POST', '/api/contact', req);
  if (params) {
    if (!rateLimit(`contact:${ip}`, loose, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many messages. Try again later.', 'RATE_LIMIT');
    }
    return send(res, 201, saveContact(db, body));
  }

  params = match('POST', '/api/auth/register', req);
  if (params) {
    if (!rateLimit(`register:${ip}`, loose, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many registration attempts. Try again later.', 'RATE_LIMIT');
    }
    return send(res, 201, await registerUser(db, body));
  }

  params = match('POST', '/api/auth/verify', req);
  if (params) return send(res, 200, verifyEmail(db, body.token));

  params = match('POST', '/api/auth/resend', req);
  if (params) return send(res, 200, resendVerification(db, body.email));

  params = match('POST', '/api/auth/login', req);
  if (params) {
    if (!rateLimit(`login:${ip}`, loose, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many sign-in attempts. Try again later.', 'RATE_LIMIT');
    }
    const result = await loginUser(db, body.email, body.password);
    setSessionCookie(res, result.token, req);
    return send(res, 200, result.view);
  }

  params = match('POST', '/api/auth/logout', req);
  if (params) {
    logoutUser(db, token);
    setSessionCookie(res, '', req);
    return send(res, 200, { ok: true });
  }

  params = match('POST', '/api/auth/forgot', req);
  if (params) {
    if (!rateLimit(`forgot:${ip}`, loose, 15 * 60 * 1000)) {
      throw new HttpError(429, 'Too many reset requests. Try again later.', 'RATE_LIMIT');
    }
    return send(res, 200, requestPasswordReset(db, body.email));
  }

  params = match('POST', '/api/auth/reset', req);
  if (params) return send(res, 200, await resetPassword(db, body.token, body.password));

  params = match('GET', '/api/session', req);
  if (params) {
    const auth = readAuth(db, token);
    return send(res, 200, auth ? auth.view : { user: null, payments: describePayments() });
  }

  params = match('POST', '/api/billing/webhook', req);
  if (params) return send(res, 200, applyWebhook(db, rawBody, req.headers['x-dukaanos-signature']));

  const auth = requireUser(db, token);

  params = match('PATCH', '/api/account', req);
  if (params) return send(res, 200, { user: await updateAccount(db, auth.user, body) });

  params = match('POST', '/api/account/password', req);
  if (params) return send(res, 200, await changePassword(db, auth.user, body.currentPassword, body.nextPassword));

  params = match('POST', '/api/billing/select', req);
  if (params) return send(res, 200, selectPlan(db, auth.user, auth.session, body.planId));

  params = match('POST', '/api/billing/test-confirm', req);
  if (params) {
    return send(res, 200, confirmTestPayment(db, auth.user, auth.session, body.paymentId, body.acknowledgement));
  }

  params = match('POST', '/api/billing/change', req);
  if (params) return send(res, 200, changePlan(db, auth.user, auth.session, body.planId));

  params = match('POST', '/api/billing/cancel', req);
  if (params) return send(res, 200, cancelSubscription(db, auth.user, auth.session));

  params = match('GET', '/api/billing', req);
  if (params) return send(res, 200, billingSummary(db, auth.user, auth.session));

  params = match('POST', '/api/onboarding', req);
  if (params) return send(res, 200, completeOnboarding(db, auth.user, auth.session, body));

  params = match('GET', '/api/workspace', req);
  if (params) return send(res, 200, workspaceBundle(db, auth.user, auth.session));

  params = match('POST', '/api/session/organization', req);
  if (params) return send(res, 200, switchOrganization(db, auth.user, auth.session, body.organizationId));

  params = match('POST', '/api/inventory/adjust', req);
  if (params) return send(res, 200, adjustInventory(db, auth.user, auth.session, body));

  params = match('POST', '/api/dev/expire-subscription', req);
  if (params) return send(res, 200, expireOwnTestSubscription(db, auth.user, auth.session));

  params = match('POST', '/api/products', req);
  if (params) return send(res, 201, saveProduct(db, auth.user, auth.session, body));

  params = match('PATCH', '/api/products/:id', req);
  if (params) return send(res, 200, saveProduct(db, auth.user, auth.session, { ...body, id: params.id }));

  params = match('POST', '/api/customers', req);
  if (params) return send(res, 201, createCustomer(db, auth.user, auth.session, body));

  params = match('GET', '/api/customers/:id', req);
  if (params) {
    const bundle = workspaceBundle(db, auth.user, auth.session);
    const customer = bundle.customers.find((item) => item.id === params.id);
    if (!customer) throw new HttpError(404, 'Customer not found.', 'NOT_FOUND');
    return send(res, 200, { customer });
  }

  params = match('POST', '/api/suppliers', req);
  if (params) return send(res, 201, createSupplier(db, auth.user, auth.session, body));

  params = match('POST', '/api/sales', req);
  if (params) return send(res, 201, createSale(db, auth.user, auth.session, body));

  params = match('PATCH', '/api/sales/:id', req);
  if (params) return send(res, 200, updateSaleStatus(db, auth.user, auth.session, params.id, body.status));

  params = match('POST', '/api/purchases', req);
  if (params) return send(res, 201, createPurchase(db, auth.user, auth.session, body));

  params = match('POST', '/api/expenses', req);
  if (params) return send(res, 201, createExpense(db, auth.user, auth.session, body));

  params = match('POST', '/api/payments', req);
  if (params) return send(res, 201, createBusinessPayment(db, auth.user, auth.session, body));

  params = match('PATCH', '/api/payments/:id', req);
  if (params) return send(res, 200, updatePaymentStatus(db, auth.user, auth.session, params.id, body.status));

  params = match('PATCH', '/api/settings', req);
  if (params) return send(res, 200, updateBusinessSettings(db, auth.user, auth.session, body));

  params = match('POST', '/api/members', req);
  if (params) return send(res, 201, inviteMember(db, auth.user, auth.session, body));

  params = match('GET', '/api/admin/overview', req);
  if (params) return send(res, 200, adminOverview(db, auth.user));

  params = match('GET', '/api/admin/organizations', req);
  if (params) return send(res, 200, { organizations: adminOrganizations(db, auth.user) });

  params = match('GET', '/api/admin/users', req);
  if (params) return send(res, 200, { users: adminUsers(db, auth.user) });

  params = match('GET', '/api/admin/events', req);
  if (params) return send(res, 200, { events: adminEvents(db, auth.user) });

  params = match('POST', '/api/admin/organizations/:id/suspend', req);
  if (params) return send(res, 200, setOrganizationSuspended(db, auth.user, params.id, true));

  params = match('POST', '/api/admin/organizations/:id/unsuspend', req);
  if (params) return send(res, 200, setOrganizationSuspended(db, auth.user, params.id, false));

  params = match('PATCH', '/api/admin/plans/:id', req);
  if (params) return send(res, 200, { plan: adminUpdatePlan(db, auth.user, params.id, body) });

  throw new HttpError(404, 'Not found.', 'NOT_FOUND');
}

export function createServer(db) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      req.pathname = url.pathname.replace(/\/$/, '') || '/';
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
      const rawBody = ['GET', 'HEAD'].includes(req.method) ? '' : await readBody(req);
      if (req.pathname === '/api/billing/webhook') {
        await route(req, res, db, rawBody);
        return;
      }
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
  });
}

export function startServer({ dbPath, port = 8787, host = '127.0.0.1' } = {}) {
  const db = openDatabase(dbPath);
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
  const host = process.env.HOST || '127.0.0.1';
  startServer({ port, host }).then((server) => {
    const address = server.address();
    console.log(`DukaanOS API listening on http://${host}:${address.port}`);
  });
}
