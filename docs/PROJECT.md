# DukaanOS

Multi-tenant business workspace. Each customer has an account, one organization, a subscription, and records that other customers cannot read.

## Stack and runtime

- React 19, Vite 6, Tailwind 4, React Router 7
- Node.js API on 127.0.0.1:8787, proxied by Vite at http://localhost:5173/api
- SQLite via `node:sqlite` at `server/data/dukaanos.sqlite` when `DATABASE_URL` is unset
- PostgreSQL via `pg` when `DATABASE_URL` is set. Apply `supabase/migrations/20261208000000_init.sql` once with `npm run db:migrate`. The React app does not open the database.

## How to run / test / build

```bash
npm install
copy .env.example .env
npm run dev
npm test
npm run build
npm run db:migrate
```

`npm run dev` starts the API and Vite. `npm test` uses a temporary SQLite file even if `DATABASE_URL` is set. Postgres checks run only when `DUKAANOS_PG_TEST_URL` points at a disposable database. `npm run db:migrate` reads `DATABASE_URL`, applies the existing SQL file once, and does not open the SQLite file. `npm run seed:demo` creates one labelled sample workspace when `DEMO_OWNER_EMAIL` and `DEMO_OWNER_PASSWORD` are set. `npm run seed:plans` creates four local sample workspaces (`is_demo`) and writes passwords to `server/data/test-accounts.local.txt`. It refuses to run when `NODE_ENV=production`. Seed commands stay on SQLite and do not run on server start.

## Folder map

- `src/pages` dashboard modules, marketing, auth, billing, admin
- `src/context/AppContext.jsx` session and tenant data for the existing screens
- `shared/plans.js` catalogue seeded into `subscription_plans`
- `server/` API, SQLite schema, Postgres adapter (`server/db.js`, `server/migrate-pg.js`)
- `supabase/migrations` one-time Postgres schema and row level security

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

See `.env.example`. Names: `NODE_ENV`, `HOST`, `PORT`, `APP_ORIGIN`, `APP_ORIGINS`, `VITE_API_BASE`, `SESSION_SECRET`, `PAYMENTS_MODE`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_PROVIDER`, `PLATFORM_ADMIN_EMAILS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `DUKAANOS_DB_PATH`, `DATABASE_URL`, `DUKAANOS_PG_TEST_URL`, `DEMO_OWNER_EMAIL`, `DEMO_OWNER_PASSWORD`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

SMTP sends mail only when `SMTP_HOST` and `SMTP_FROM` are set. Development also shows the verification link. Production does not.

## Do not change

- Do not activate a paid plan from a button click without server confirmation.
- Do not load one customer's rows into another session.
- Do not commit `.env`, `server/data`, `DATABASE_URL`, or the Supabase secret key.
- Do not copy the SQLite file into Postgres. Migrate an empty database, then let the API insert the plan catalogue.

## Current WIP + next steps

- Local API and RLS migration are in place. Supabase Auth is not connected.
- Print uses the browser dialog for an 80mm receipt, a 58mm receipt, or an A4 invoice. The shopkeeper picks the printer in that dialog. There is no silent print. Save as PDF is the dialog option, not a separate PDF file.
- A sale return restores stock once. A purchase can wait for receiving. Repeating the return, the receipt, or the same Idempotency-Key does not move stock again.
- SMTP sends verification and reset mail only when `SMTP_HOST` and `SMTP_FROM` are set. The API reports `delivered: false` when they are not.
- Sign-in waits for `/api/session`. It does not send the browser to `/dashboard` without a verified user. A new workspace has no products, sales, or customers until that business adds them. Existing saved workspaces are left in the database.
- The public Vercel site is still website-only until the Node API is deployed and `VITE_API_BASE` is set.
- Postgres is implemented behind `DATABASE_URL` after `npm run db:migrate`. No hosted database is connected, and SnapDeploy is not configured.
- Paid plans use Pay Now. The server prices the plan, stores a pending manual request, and activates only after a platform admin approves the transfer and the user enters a one-time email code. The free trial still opens the dashboard with trial modules only. Test confirmation and the signed webhook remain available. No card gateway is connected.
- Mail delivery is not connected. Approval still records the payment as approved, and the plan stays inactive until the code is delivered and entered.
- Shop payments can be Cash, bank transfer, card, Easypaisa, JazzCash, or Raast. A receipt does not verify a payment.
- Sales reject insufficient stock. Stock adjustments are stored per organization.
- The public site WhatsApp button opens `https://wa.me/923311367234` in a new tab. It is mounted once in the marketing layout, so Home, Features, Solutions, Pricing, About, and Contact share it. Set `WHATSAPP_ENABLED` to false in `src/components/marketing/WhatsAppButton.jsx` to show the “available soon” notice instead. No WhatsApp API is connected.

## Recent decisions

- 2026-12-08: Node API plus SQLite is the running backend because no Supabase project credentials were configured. Postgres RLS is the migration to apply before any direct client access.
- 2026-12-08: Development plan accounts are seeded locally and kept out of git. Production checkout still requires server-side payment confirmation.
- 2026-12-08: The Vercel site was a static frontend, so `/api/plans` returned 404 and the pricing page showed "Request failed." `api/gateway.js` serves the published catalogue for `/api/plans` and a JSON 503 for every other API route. Nested paths such as `/api/auth/register` are rewritten to that function. Workspace actions still need the Node API.
- 2026-12-09: Production signup stays unavailable until the Node API is hosted with a disk. SQLite cannot persist on Vercel. The browser site must set `VITE_API_BASE` to that API origin. The API allows that origin through `APP_ORIGINS` and sets `SameSite=None; Secure` only for an https cross-site request.
- 2026-12-09: Email verification is a one-time token stored as a hash. Opening the link saves `email_verified_at` and creates that user's workspace. The verify page no longer keeps the unverified message after success. Pricing and payment confirmation were left unchanged.
- 2026-12-09: `/signin` only leaves the form when `destinationFor` returns a path for the checked session. Saved workspaces such as Ahmed Traders stay in SQLite; they are not seeded demo rows.
- 2026-12-09: The running API stays the existing Node server. A second Express/Prisma app was not added. Postgres RLS SQL now includes returns and idempotency tables.
- 2026-12-10: The plan chosen at signup is stored on that workspace. Trial starts immediately. Starter, Growth, and Business stay unpaid until the existing payment confirmation. Module access uses `shared/plans.js` and is enforced on the API.
- 2026-12-10: Checkout requires the session cookie set at sign-in. Verification does not create that session. Starter, Growth, and Business dashboards follow different feature sets.
- 2026-12-10: The Vercel site is still the static stub. Production signup needs a separate Node host, a new SQLite file, and `VITE_API_BASE` set before the frontend build. Cross-site session cookies are `Partitioned`.
- 2026-12-11: SQLite remains the default. `DATABASE_URL` selects Postgres, transactions use a dedicated pool client, and `npm run db:migrate` applies the existing SQL file once.
- 2026-12-11: Dashboard totals come from the signed-in workspace. A sale can override the selling price. A purchase can add extra charges and can wait to receive stock. No new tables.
- 2026-12-14: Manual subscription payments live in `manual_payment_requests`. `npm run db:migrate` applies that table after the original schema. The activation code is stored as a hash and is not returned by the API.

## Production API

Checked 2026-12-10: `https://dukaanos-six.vercel.app/api/health` and `/api/auth/register` return HTTP 503, `service: vercel-static`, `API_NOT_CONFIGURED`. The site is not connected. Do not deploy the API onto Vercel.

Host `node server/index.js` as one long-running process with a persistent disk. Without `DATABASE_URL`, SQLite is a single file (`DUKAANOS_DB_PATH`, otherwise `server/data/dukaanos.sqlite`). Start that file empty on the server. The first boot inserts the plan catalogue only. Do not copy the local database. With `DATABASE_URL`, run `npm run db:migrate` once against that empty database before boot. The API role must bypass forced row level security (Supabase `postgres`, or a Neon role that can `SET ROLE neon_superuser`). A second API instance can share Postgres. It would not share a SQLite file.

Vercel, set before the frontend build, then redeploy: `VITE_API_BASE` = the API origin, no path and no trailing slash. The browser then calls that host with `credentials: include`. Requests to the Vercel domain `/api` stay on the stub.

API host: `HOST=0.0.0.0`, `NODE_ENV=production`, `SESSION_SECRET`, `APP_ORIGIN=https://dukaanos-six.vercel.app`, `APP_ORIGINS=https://dukaanos-six.vercel.app`, `PAYMENTS_MODE`, and either `DATABASE_URL` or `DUKAANOS_DB_PATH` on the disk. Add `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, and auth fields if the provider requires them, or production signup cannot be verified. `PAYMENTS_MODE=live` refuses the test phrase and waits for `PAYMENT_WEBHOOK_SECRET`. An https cross-site login sets `HttpOnly; Secure; SameSite=None; Partitioned`.

`GET /api/health` on the Node process must return `service: dukaanos-api` before any signup test. Two new emails, each choosing a plan, verifying, signing in, and confirming the other account's records are absent, is the production check. It has not been run.
