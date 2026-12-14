import Stripe from "npm:stripe@23.3.0";
import { json, preflight, requiredEnv } from "../_shared/http.ts";

Deno.serve(async request => {
  const options = preflight(request);
  if (options) return options;
  if (request.method !== "GET" && request.method !== "POST") return json(request, { error: "Method not allowed." }, 405);
  try {
    const stripe = new Stripe(requiredEnv("STRIPE_SECRET_KEY"));
    const price = await stripe.prices.retrieve(requiredEnv("STRIPE_PRICE_ID"), { expand: ["product"] });
    if (!price.active || price.type !== "recurring" || !price.unit_amount || !price.recurring) {
      return json(request, { error: "The subscription price is not configured." }, 503);
    }
    return json(request, {
      active: true,
      productName: typeof price.product === "object" ? price.product.name : "Vault Pro",
      currency: price.currency,
      unitAmount: price.unit_amount,
      interval: price.recurring.interval_count === 1 ? price.recurring.interval : `${price.recurring.interval_count} ${price.recurring.interval}s`,
    }, 200);
  } catch (error) {
    console.error("Unable to read the public plan price:", error);
    return json(request, { error: "Plan pricing is not available." }, 503);
  }
});
