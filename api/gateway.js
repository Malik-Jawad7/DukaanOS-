import { openDatabase } from '../server/db.js';
import { handleApiRequest } from '../server/index.js';
import { scrub } from '../server/pg-sql.js';
import { PLANS } from '../shared/plans.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

function resolveRequestTarget(req) {
  const url = new URL(req.url || '/', 'https://dukaanos.local');
  const forwarded = url.searchParams.get('path') || '';
  const query = new URLSearchParams(url.searchParams);
  query.delete('path');

  const pathname = forwarded
    ? (`/api/${forwarded}`.replace(/\/+/g, '/').replace(/\/$/, '') || '/api')
    : (url.pathname.replace(/\/$/, '') || '/api');

  return { pathname, query };
}

function sendJson(res, status, payload, cacheControl = 'no-store') {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendPublishedPlans(res) {
  sendJson(
    res,
    200,
    {
      source: 'published-catalogue',
      currency: 'PKR',
      plans: PLANS.map((plan) => ({
        ...plan,
        priceCents: Math.round(plan.pricePkr * 100),
        active: true,
      })),
    },
    'public, max-age=300'
  );
}

async function getDatabase() {
  const databaseUrl = process.env.DATABASE_URL || '';
  if (!databaseUrl) {
    const err = new Error('DATABASE_URL is not configured on this Vercel environment.');
    err.code = 'DATABASE_NOT_CONFIGURED';
    throw err;
  }
  if (!globalThis.__dukaanosPgPromise) {
    globalThis.__dukaanosPgPromise = openDatabase(undefined, {
      driver: 'postgres',
      databaseUrl,
    }).catch((error) => {
      globalThis.__dukaanosPgPromise = null;
      throw error;
    });
  }
  return globalThis.__dukaanosPgPromise;
}

/**
 * Vercel Serverless Function entrypoint.
 * Reuses the full DukaanOS Node backend (`server/index.js` -> `server/domain.js`
 * + `server/manual-payments.js`) backed by PostgreSQL (`DATABASE_URL`).
 */
export default async function handler(req, res) {
  const { pathname, query } = resolveRequestTarget(req);

  if (req.method === 'GET' && pathname === '/api/health/live') {
    sendJson(res, 200, { ok: true, service: 'dukaanos-api', runtime: 'vercel-serverless' });
    return;
  }

  let db;
  try {
    db = await getDatabase();
  } catch (error) {
    if (req.method === 'GET' && pathname === '/api/plans') {
      sendPublishedPlans(res);
      return;
    }
    const code = error?.code === 'DATABASE_NOT_CONFIGURED' ? 'DATABASE_NOT_CONFIGURED' : 'DATABASE_UNAVAILABLE';
    const message = error?.code === 'DATABASE_NOT_CONFIGURED'
      ? 'DATABASE_URL is not configured on this deployment. Add it in Vercel Project Settings → Environment Variables.'
      : `Database connection failed: ${scrub(error?.message || 'Unable to connect to PostgreSQL.')}`;
    sendJson(res, 503, { ok: false, service: 'dukaanos-api', error: message, code });
    return;
  }

  await handleApiRequest(req, res, db, { pathname, query });
}
