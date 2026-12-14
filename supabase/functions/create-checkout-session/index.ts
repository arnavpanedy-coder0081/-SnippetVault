import Stripe from "npm:stripe@23.3.0";
import { authenticatedUser, json, preflight, requiredEnv } from "../_shared/http.ts";

Deno.serve(async request => {
  const options = preflight(request);
  if (options) return options;
  if (request.method !== "POST") return json(request, { error: "Method not allowed." }, 405);
  try {
    const { client, user } = await authenticatedUser(request);
    const { data: profile, error: profileError } = await client.from("profiles").select("pro_active, stripe_customer_id").eq("id", user.id).maybeSingle();
    if (profileError) throw profileError;
    if (profile?.pro_active) return json(request, { error: "Vault Pro is already active. Use subscription management instead." }, 409);
    if (!user.email) return json(request, { error: "An email address is required for billing." }, 400);

    const stripe = new Stripe(requiredEnv("STRIPE_SECRET_KEY"));
    const appUrl = new URL(requiredEnv("APP_URL"));
    if (appUrl.protocol !== "https:" && appUrl.hostname !== "localhost") throw new Error("APP_URL must use HTTPS.");
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: requiredEnv("STRIPE_PRICE_ID"), quantity: 1 }],
      customer: profile?.stripe_customer_id || undefined,
      customer_email: profile?.stripe_customer_id ? undefined : user.email,
      client_reference_id: user.id,
      metadata: { user_id: user.id },
      subscription_data: { metadata: { user_id: user.id } },
      success_url: new URL("?billing=success", appUrl).toString(),
      cancel_url: new URL("upgrade.html?billing=cancelled", appUrl).toString(),
      allow_promotion_codes: true,
    }, { idempotencyKey: `vault-pro-${user.id}-${Math.floor(Date.now() / 60_000)}` });
    if (!session.url?.startsWith("https://")) throw new Error("Stripe did not return a secure checkout URL.");
    return json(request, { url: session.url });
  } catch (error) {
    console.error("Checkout session was not created:", error);
    return json(request, { error: "Secure checkout is unavailable right now. Check your account and try again." }, 400);
  }
});
