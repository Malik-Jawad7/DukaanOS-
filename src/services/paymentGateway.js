/**
 * Future Payment Gateway Readiness Layer
 * -----------------------------------------------------------------------------
 * Defines provider descriptors and adapter contracts so authorised merchant
 * integrations can be wired later via a secure backend + webhook verification.
 *
 * IMPORTANT:
 * - No real merchant API endpoints, keys, or secrets exist in the frontend.
 * - Real payment processing requires approved merchant accounts, official
 *   provider documentation, server-side signing, and verified webhook callbacks.
 */

export const GATEWAY_PROVIDERS = [
  {
    id: 'easypaisa_merchant',
    name: 'Easypaisa Merchant Checkout',
    methodLabel: 'Easypaisa',
    mode: 'Manual Ledger (Frontend Demo)',
    readiness: 'Adapter Contract Ready',
    requirements: [
      'Approved Easypaisa Merchant Store ID',
      'Backend HMAC / RSA request signing',
      'Verified IPN / webhook callback endpoint',
    ],
  },
  {
    id: 'jazzcash_merchant',
    name: 'JazzCash Merchant Portal',
    methodLabel: 'JazzCash',
    mode: 'Manual Ledger (Frontend Demo)',
    readiness: 'Adapter Contract Ready',
    requirements: [
      'JazzCash Merchant ID & Integrity Salt on server',
      'Server-side SecureHash generation',
      'Return URL & server-to-server status inquiry',
    ],
  },
  {
    id: 'bank_transfer_api',
    name: 'Bank IBFT / Corporate Collection',
    methodLabel: 'Bank Transfer',
    mode: 'Manual Ledger (Frontend Demo)',
    readiness: 'Adapter Contract Ready',
    requirements: [
      'Partner bank corporate API / host-to-host agreement',
      'mTLS / OAuth2 server credentials',
      'Statement reconciliation & settlement webhooks',
    ],
  },
  {
    id: 'raast_authorized',
    name: 'Raast Instant Payment (via Authorised Provider)',
    methodLabel: 'Raast',
    mode: 'Manual Ledger (Frontend Demo)',
    readiness: 'Adapter Contract Ready',
    requirements: [
      'Authorised bank / EMI Raast merchant aggregator onboarding',
      'Dynamic QR / Alias request-to-pay backend service',
      'Signed settlement notification handler',
    ],
  },
];

/**
 * Placeholder adapter factory for future backend-backed payment verification.
 * Currently returns a non-executing descriptor so no fake live confirmations occur.
 */
export function getGatewayReadinessStatus(paymentMethod) {
  const match = GATEWAY_PROVIDERS.find((p) => p.methodLabel === paymentMethod);
  if (!match) {
    return {
      integrated: false,
      providerName: paymentMethod,
      message: 'Recorded locally in manual ledger mode (frontend demo).',
    };
  }
  return {
    integrated: false,
    providerName: match.name,
    readiness: match.readiness,
    message:
      'Recorded in local ledger mode. Live gateway verification requires an authorised merchant backend and webhook.',
  };
}
