import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("cloud database enables RLS and only exposes owner-scoped Pro snippet access", async () => {
  const sql = await read("supabase/migrations/202612120001_snippetvault.sql");
  assert.match(sql, /alter table public\.profiles enable row level security/i);
  assert.match(sql, /alter table public\.snippets enable row level security/i);
  assert.match(sql, /\(select auth\.uid\(\)\) = user_id/i);
  assert.match(sql, /public\.is_snippetvault_pro\(\)/i);
  assert.match(sql, /revoke all on public\.profiles from anon, authenticated/i);
  assert.doesNotMatch(sql, /grant .*update on public\.profiles to authenticated/i);
});

test("checkout verifies a signed-in user and uses a server-side Stripe price", async () => {
  const source = await read("supabase/functions/create-checkout-session/index.ts");
  assert.match(source, /authenticatedUser\(request\)/);
  assert.match(source, /requiredEnv\("STRIPE_PRICE_ID"\)/);
  assert.match(source, /mode:\s*"subscription"/);
  assert.match(source, /success_url:/);
  assert.match(source, /startsWith\("https:\/\/"\)/);
  assert.doesNotMatch(source, /request\.json\(\).*price/i);
});

test("webhooks verify Stripe signatures over the raw request body", async () => {
  const source = await read("supabase/functions/stripe-webhook/index.ts");
  const sql = await read("supabase/migrations/202612120001_snippetvault.sql");
  assert.match(source, /await request\.text\(\)/);
  assert.match(source, /constructEventAsync\(rawBody, signature/);
  assert.match(source, /STRIPE_WEBHOOK_SECRET/);
  assert.match(source, /"customer\.subscription\.updated"/);
  assert.match(source, /stripe_event_created: event\.created/);
  assert.match(source, /\.lte\("stripe_event_created", event\.created\)/);
  assert.match(sql, /stripe_event_created bigint not null default 0/);
});

test("billing failures do not send provider error details to the browser", async () => {
  const checkout = await read("supabase/functions/create-checkout-session/index.ts");
  const portal = await read("supabase/functions/billing-portal/index.ts");
  assert.match(checkout, /console\.error\("Checkout session was not created:"/);
  assert.match(checkout, /Secure checkout is unavailable right now/);
  assert.doesNotMatch(checkout, /error\.message \|\|/);
  assert.match(portal, /console\.error\("Billing portal session was not created:"/);
  assert.match(portal, /Subscription management is unavailable right now/);
  assert.doesNotMatch(portal, /error\.message \|\|/);
});

test("browser configuration contains no service-role or Stripe secret", async () => {
  const config = await read("supabase-config.js");
  const browserScripts = (await read("app.js")) + (await read("account.js")) + (await read("upgrade.js"));
  assert.match(config, /publishableKey/);
  assert.doesNotMatch(config + browserScripts, /service_role|sb_secret_|sk_live_|STRIPE_SECRET_KEY/i);
});
