import { PLANS } from '../shared/plans.js';

function routeOf(req) {
  const url = new URL(req.url || '/', 'https://dukaanos.local');
  const forwarded = url.searchParams.get('path') || '';
  return `/api/${forwarded}`.replace(/\/+$/, '') || '/api';
}

function sendPlans(res) {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).json({
    source: 'published-catalogue',
    plans: PLANS.map((plan) => ({
      ...plan,
      priceCents: Math.round(plan.priceUsd * 100),
      active: true,
    })),
  });
}

/**
 * Vercel only hosts the website. Every /api request is rewritten here so a
 * nested path such as /api/auth/register returns JSON instead of an HTML 404.
 * This function does not register users or store data.
 */
export default function handler(req, res) {
  const route = routeOf(req);
  if (req.method === 'GET' && route === '/api/plans') {
    sendPlans(res);
    return;
  }
  const body = {
    ok: false,
    service: 'vercel-static',
    persistence: 'none',
    error: 'This host is the website only. The DukaanOS API is a separate Node process and is not connected here.',
    code: 'API_NOT_CONFIGURED',
  };
  res.status(503).json(req.method === 'GET' && route === '/api/health' ? body : { error: body.error, code: body.code });
}
