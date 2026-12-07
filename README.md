# DukaanOS

Business workspace for sales, inventory, purchases, customers, suppliers, payments, and reports. Each account has its own organization. Another customer cannot read those records.

## Run locally

```bash
npm install
copy .env.example .env
npm run dev
```

Open http://localhost:5173/. The API listens on http://127.0.0.1:8787 and Vite proxies `/api`.

```bash
npm test
npm run build
```

Apply the Postgres migration in `supabase/migrations` only when you have a database. The React app does not use Supabase credentials until that project exists. Do not put `SUPABASE_SERVICE_ROLE_KEY` in a `VITE_` variable.

## Email and payments

Development shows verification and reset links on the screen because SMTP is not connected. Accounts are not verified until that link is used.

`PAYMENTS_MODE=test` requires the phrase `CONFIRM TEST PAYMENT` on the checkout page. That is a labelled test payment, not a card charge. `live` mode leaves the plan pending until `POST /api/billing/webhook` arrives with a valid `x-dukaanos-signature`.

Set `PLATFORM_ADMIN_EMAILS` to your own email, then register that address. There is no shared admin password.

`npm run seed:demo` creates one sample workspace when `DEMO_OWNER_EMAIL` and `DEMO_OWNER_PASSWORD` are set. New accounts do not receive that data.

## More detail

See `docs/PROJECT.md`.
