import { PLANS } from '../shared/plans.js';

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
 * The public Vercel site does not run the Node API. GET /api/plans returns
 * the same catalogue the server seeds. Every other route explains that the
 * API is not connected, instead of an HTML 404.
 */
export default function handler(req, res) {
  const path = String(req.url || '').split('?')[0];
  if (req.method === 'GET' && path.endsWith('/api/plans')) {
    sendPlans(res);
    return;
  }
  res.status(503).json({
    error: 'The DukaanOS API is not connected to this website. Sign-in, registration, contact, and workspace actions need the API server. Pricing is available from the published catalogue.',
    code: 'API_NOT_CONFIGURED',
  });
}
