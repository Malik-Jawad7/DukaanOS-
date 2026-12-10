# DukaanOS

Multi-tenant business workspace. Each customer has an account, one organization, a subscription, and records that other customers cannot read.

## Stack and runtime

- React 19, Vite 6, Tailwind 4, React Router 7
- Node.js API on 127.0.0.1:8787, proxied by Vite at http://localhost:5173/api
- SQLite via `node:sqlite` at `server/data/dukaanos.sqlite`
- PostgreSQL/Supabase SQL with row level security in `supabase/migrations`. The React app does not talk to Supabase until that project is configured. Do not put the secret server key in frontend env.

## How to run / test / build

```bash
npm install
copy .env.example .env
npm run dev
npm test
npm run build
```

`npm run dev` starts the API and Vite. `npm run seed:demo` creates one labelled sample workspace when `DEMO_OWNER_EMAIL` and `DEMO_OWNER_PASSWORD` are set. `npm run seed:plans` creates four local sample workspaces (`is_demo`) and writes passwords to `server/data/test-accounts.local.txt`. It refuses to run when `NODE_ENV=production`. Neither command runs on server start, and neither writes into an existing workspace.

## Folder map

- `src/pages` dashboard modules, marketing, auth, billing, admin
- `src/context/AppContext.jsx` session and tenant data for the existing screens
- `shared/plans.js` catalogue seeded into `subscription_plans`
- `server/` API, SQLite schema, tenant checks
- `supabase/migrations` Postgres policies for a later direct-database deployment

## Key flows and business rules

- Pricing links open signup with `?plan=`. Registration stores that plan id on the signup draft after checking it against `subscription_plans`. Verification attaches that same plan to the new workspace. Trial becomes `trialing`. Starter, Growth, and Business stay `pending_payment` until the existing payment confirmation. Sign-in then opens checkout. No plan is substituted silently.
- Starter ($30) is one location: sales, inventory, customers, expenses, basic reports. Growth ($60) adds POS, purchases, suppliers, payments, warehouses, transfers, and analytics, still one branch. Business ($100) adds branches, staff roles, audit, and the consolidated dashboard. The API rejects a module the active plan does not include.
- Signup without a plan still opens a workspace and leaves it without a subscription. Trial is once per email (`trial_claims`).
- Paid plans stay `pending` until test confirmation (`PAYMENTS_MODE=test` and the phrase `CONFIRM TEST PAYMENT`) or a signed webhook. The browser cannot mark a payment successful.
- Expired, cancelled, and past-due workspaces can still be read. Writes return 403. Data is not deleted.
- Every business query is filtered by the session organization id.

## Auth / tenancy / payments constraints

- Passwords are scrypt hashes. Session token is an HttpOnly cookie. The database stores only a hash of that token.
- Platform admins are emails in `PLATFORM_ADMIN_EMAILS`. There is no shared admin password.
- Card numbers, CVV, PINs, and one-time passwords are rejected on payment notes.
- Cross-organization ids in the request body are ignored.

## Env vars

See `.env.example`. Names: `NODE_ENV`, `HOST`, `PORT`, `APP_ORIGIN`, `APP_ORIGINS`, `VITE_API_BASE`, `SESSION_SECRET`, `PAYMENTS_MODE`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_PROVIDER`, `PLATFORM_ADMIN_EMAILS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `DUKAANOS_DB_PATH`, `DEMO_OWNER_EMAIL`, `DEMO_OWNER_PASSWORD`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

SMTP names are reserved. The server does not send mail yet. Development shows the verification link. Production does not.

## Do not change

- Do not activate a paid plan from a button click without server confirmation.
- Do not load one customer's rows into another session.
- Do not commit `.env`, `server/data`, or the Supabase secret key.

## Current WIP + next steps

- Local API and RLS migration are in place. Supabase Auth is not connected.
- Print uses the browser dialog on saved invoices, purchases, payments, expenses, ledgers, and reports.
- A sale return restores stock once. A purchase can wait for receiving. Repeating the return, the receipt, or the same Idempotency-Key does not move stock again.
- SMTP sends verification and reset mail only when `SMTP_HOST` and `SMTP_FROM` are set. The API reports `delivered: false` when they are not.
- Sign-in waits for `/api/session`. It does not send the browser to `/dashboard` without a verified user. A new workspace has no products, sales, or customers until that business adds them. Existing saved workspaces are left in the database.
- The public Vercel site is still website-only until the Node API is deployed and `VITE_API_BASE` is set.
- Recurring card capture needs a real provider and webhook secret. Until then, paid activation is test-mode or webhook-only.
- Mail delivery is not connected.
- Shop payments can be Cash, bank transfer, card, Easypaisa, JazzCash, or Raast. A receipt does not verify a payment.
- Sales reject insufficient stock. Stock adjustments are stored per organization.

## Recent decisions

- 2026-12-08: Node API plus SQLite is the running backend because no Supabase project credentials were configured. Postgres RLS is the migration to apply before any direct client access.
- 2026-12-08: Development plan accounts are seeded locally and kept out of git. Production checkout still requires server-side payment confirmation.
- 2026-12-08: The Vercel site was a static frontend, so `/api/plans` returned 404 and the pricing page showed "Request failed." `api/gateway.js` serves the published catalogue for `/api/plans` and a JSON 503 for every other API route. Nested paths such as `/api/auth/register` are rewritten to that function. Workspace actions still need the Node API.
- 2026-12-09: Production signup stays unavailable until the Node API is hosted with a disk. SQLite cannot persist on Vercel. The browser site must set `VITE_API_BASE` to that API origin. The API allows that origin through `APP_ORIGINS` and sets `SameSite=None; Secure` only for an https cross-site request.
- 2026-12-09: Email verification is a one-time token stored as a hash. Opening the link saves `email_verified_at` and creates that user's workspace. The verify page no longer keeps the unverified message after success. Pricing and payment confirmation were left unchanged.
- 2026-12-09: `/signin` only leaves the form when `destinationFor` returns a path for the checked session. Saved workspaces such as Ahmed Traders stay in SQLite; they are not seeded demo rows.
- 2026-12-09: The running API stays the existing Node server. A second Express/Prisma app was not added. Postgres RLS SQL now includes returns and idempotency tables. Switching the live database to Postgres still needs a database URL and is not done.
- 2026-12-10: The plan chosen at signup is stored on that workspace. Trial starts immediately. Starter, Growth, and Business stay unpaid until the existing payment confirmation. Module access uses `shared/plans.js` and is enforced on the API.
- 2026-12-10: Checkout requires the session cookie set at sign-in. Verification does not create that session. Starter, Growth, and Business dashboards follow different feature sets.

## Production API

The website at `https://dukaanos-six.vercel.app` does not run accounts, sales, or payments. Deploy `node server/index.js` on a host with a persistent disk. Set `HOST=0.0.0.0`, `NODE_ENV=production`, `SESSION_SECRET`, `APP_ORIGIN=https://dukaanos-six.vercel.app`, `APP_ORIGINS=https://dukaanos-six.vercel.app`, and `PAYMENTS_MODE`. Then set Vercel `VITE_API_BASE` to the API origin and redeploy the frontend. `GET /api/health` on the Node process returns `service: dukaanos-api`. The Vercel stub returns `service: vercel-static` and HTTP 503. Do not put signup inside that stub. Paid plans still activate only after test confirmation or a signed webhook. Email links stay on screen in development until SMTP is configured.
