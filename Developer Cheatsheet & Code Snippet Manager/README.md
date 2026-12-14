# SnippetVault

SnippetVault keeps its free snippet library local to the browser. Optional accounts use Supabase Auth, and **Vault Pro** adds RLS-protected cloud sync and backup across devices. Stripe Checkout hosts the payment page; card details never pass through the SnippetVault frontend or database.

**Target GitHub Pages URL:** [https://arnavpanedy-coder0081.github.io/-SnippetVault/](https://arnavpanedy-coder0081.github.io/-SnippetVault/). The app and backend are not live until the Pages workflow and provider setup below have been completed.

## Run locally

Start a static server from this folder:

```sh
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000). The core library works without a backend. Accounts and billing remain disabled until Supabase is configured.

## Features

- Create, edit, delete, favorite, copy, and search snippets.
- Filter by language, tag, favorite, recent use, or collection; sort by date, usage, or title.
- Keyboard-first command palette, syntax-colored previews, Markdown notes, and placeholder templates.
- Dark and light themes, local JSON backups, and validated imports.
- Email/password accounts with email confirmation, sign-in, and password recovery through Supabase Auth.
- Vault Pro cloud sync across devices, protected by PostgreSQL row-level security (RLS).
- Stripe-hosted subscription checkout and customer portal; the app shows the recurring amount configured in Stripe.

## Configure accounts and billing

The public frontend needs only a Supabase project URL and publishable key. Secret keys stay in Supabase Edge Function secrets.

1. Create a Supabase project. Apply [`supabase/migrations/202612120001_snippetvault.sql`](supabase/migrations/202612120001_snippetvault.sql) using the Supabase CLI (`supabase link --project-ref <project-ref>` followed by `supabase db push`).
2. In Supabase Auth settings, enable email/password sign-up and email confirmation. Set the minimum password length to 12 and configure the Site URL and allowed redirect URLs for the deployed `login.html` and local `http://localhost:8000/login.html`. Supabase supports password-strength and leaked-password controls in project settings; turn those on when available.
3. Put the Supabase project URL and **publishable** key in `supabase-config.js`. This key is meant for browser use; RLS limits what it can access. Never put a Supabase secret/service-role key or Stripe secret in this file.
4. In Stripe, create a recurring Vault Pro price and configure the customer portal. Set the Edge Function secrets `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, and `APP_URL` (`https://arnavpanedy-coder0081.github.io/-SnippetVault/`). Supabase supplies its project URL and service key to deployed functions; do not copy the service key into frontend code.
5. Deploy the Edge Functions:

   ```sh
   supabase functions deploy billing-price
   supabase functions deploy create-checkout-session
   supabase functions deploy billing-portal
   supabase functions deploy stripe-webhook
   ```

6. Add a Stripe webhook endpoint at `https://<project-ref>.supabase.co/functions/v1/stripe-webhook` for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, and `customer.subscription.deleted`. Store the signing secret as `STRIPE_WEBHOOK_SECRET` in Supabase.
7. Confirm GitHub Pages uses **GitHub Actions** as its deployment source. The Pages workflow runs the tests and publishes the static app. The Supabase backend and Stripe secrets are configured separately from GitHub Pages.

The starter values in [`supabase/functions/.env.example`](supabase/functions/.env.example) are placeholders only. Never commit a real `.env` file. Supabase docs recommend RLS on exposed tables; the migration grants users read access only to their own profile and allows snippet reads/writes only when the server-maintained Pro entitlement is active.

## Vault Pro

Pro includes cross-device sync and a cloud copy of the current library. Subscription status comes only from verified Stripe webhooks, not browser claims. Users can manage or cancel through Stripe's customer portal. Local snippets remain available if a subscription ends; syncing then stops.

Stripe account eligibility depends on the account country and age. Stripe says users under 18 need an adult representative before the account can accept charges or transfer funds; an adult account owner must handle activation where required. See [Stripe's age requirements](https://support.stripe.com/questions/age-requirement-to-create-a-stripe-account).

## Test

Node.js 20+ is needed for the built-in test runner. The tests use Node's standard library and need no package installation:

```sh
npm test
```

Tests cover snippet validation, import/export, search, local startup and primary controls, RLS migration rules, authenticated checkout inputs, and Stripe webhook signature verification wiring. GitHub Actions runs the test command.

## Storage and privacy limits

Free libraries are stored in this browser profile. Pro libraries are copied to Supabase and remain subject to the configured project region, retention, and provider policies. Sync uses account-scoped RLS; it is not end-to-end encrypted. Browser storage can be cleared, private sessions are temporary, and cloud sync requires an active Pro subscription and working network. Keep JSON exports for independent recovery.

See the [feature guide](docs/FEATURES.md) and [account/backend setup guide](docs/BILLING-AND-DATA.md) for details.
