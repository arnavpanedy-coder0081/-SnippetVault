import Stripe from "npm:stripe@23.3.0";
import { authenticatedUser, json, preflight, requiredEnv } from "../_shared/http.ts";

Deno.serve(async request => {
  const options = preflight(request);
  if (options) return options;
  if (request.method !== "POST") return json(request, { error: "Method not allowed." }, 405);
  try {
    const { client, user } = await authenticatedUser(request);
    const { data: profile, error } = await client.from("profiles").select("stripe_customer_id").eq("id", user.id).maybeSingle();
    if (error) throw error;
    if (!profile?.stripe_customer_id) return json(request, { error: "No billing profile is linked to this account." }, 404);
    const appUrl = new URL(requiredEnv("APP_URL"));
    const stripe = new Stripe(requiredEnv("STRIPE_SECRET_KEY"));
    const portal = await stripe.billingPortal.sessions.create({ customer: profile.stripe_customer_id, return_url: new URL("upgrade.html", appUrl).toString() });
    if (!portal.url.startsWith("https://")) throw new Error("Stripe did not return a secure portal URL.");
    return json(request, { url: portal.url });
  } catch (error) {
    console.error("Billing portal session was not created:", error);
    return json(request, { error: "Subscription management is unavailable right now. Try again later." }, 400);
  }
});
