# Accounts, cloud sync, and billing

## Data flow

1. Supabase Auth verifies email/password credentials and maintains the browser session.
2. A signup trigger creates one `profiles` row per Auth user. Clients can read their own profile but cannot grant themselves Pro.
3. A signed-in Pro user reads and writes `snippets` rows through Supabase. PostgreSQL RLS checks both `auth.uid() = user_id` and the server-maintained Pro flag for every query.
4. Checkout and customer-portal URLs are created by authenticated Supabase Edge Functions. The Stripe secret and configured price ID are read only on the server.
5. Stripe sends subscription events to `stripe-webhook`. The function verifies the `Stripe-Signature` over the raw body before updating a profile with the subscription status.

The public Supabase publishable key is not an authorization boundary. RLS is. Never expose `SUPABASE_SERVICE_ROLE_KEY`, a Supabase secret key, `STRIPE_SECRET_KEY`, or `STRIPE_WEBHOOK_SECRET` to browser code.

## Provisioning checklist

- Apply the SQL migration to the intended Supabase project.
- Set Auth Site URL and redirect allowlist for the Pages app and local development. Require email confirmation; set a 12-character minimum password policy. Configure a production email sender before inviting external users.
- Configure `supabase-config.js` with the project URL and publishable key.
- Create a recurring Stripe price. Configure customer self-service in the Stripe customer portal.
- Set Edge Function secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, and `APP_URL`.
- Deploy `billing-price`, `create-checkout-session`, `billing-portal`, and `stripe-webhook`.
- Register the four subscription webhook event types listed in the README. Use Stripe test mode before switching to live mode.
- Configure the live Supabase project's Auth redirect allowlist and APP_URL before enabling GitHub Pages for public customers.

## Known boundaries

- The static app keeps an offline browser copy. Initial cloud sync merges by snippet ID and duplicate title/code; local edits win when their `updatedAt` is newer. Offline deletions are queued locally and sent on the next successful sync.
- Cloud sync is account-scoped and protected by RLS, but snippet content is not client-side end-to-end encrypted.
- The migration, auth UI, and Edge Functions are ready for configuration, but they do not create provider accounts, set prices, configure SMTP, or deploy themselves.
- CAPTCHA and custom SMTP can be enabled in Supabase project settings as a launch-hardening step.
