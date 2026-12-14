import Stripe from "npm:stripe@23.3.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { json, preflight, requiredEnv } from "../_shared/http.ts";

const stripe = new Stripe(requiredEnv("STRIPE_SECRET_KEY"));
const cryptoProvider = Stripe.createSubtleCryptoProvider();
const admin = createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false },
});

Deno.serve(async request => {
  const options = preflight(request);
  if (options) return options;
  if (request.method !== "POST") return json(request, { error: "Method not allowed." }, 405);
  const signature = request.headers.get("stripe-signature");
  if (!signature) return json(request, { error: "Missing Stripe signature." }, 400);
  let event: Stripe.Event;
  try {
    const rawBody = await request.text();
    event = await stripe.webhooks.constructEventAsync(rawBody, signature, requiredEnv("STRIPE_WEBHOOK_SECRET"), undefined, cryptoProvider);
  } catch (error) {
    console.error("Rejected invalid Stripe webhook signature:", error);
    return json(request, { error: "Invalid webhook signature." }, 400);
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id || session.client_reference_id;
      if (userId && session.customer) {
        const { error } = await admin.from("profiles").update({ stripe_customer_id: String(session.customer), stripe_subscription_id: typeof session.subscription === "string" ? session.subscription : session.subscription?.id }).eq("id", userId);
        if (error) throw error;
      }
    }
    if (["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"].includes(event.type)) {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata?.user_id;
      if (!userId) throw new Error(`Stripe subscription ${subscription.id} has no user_id metadata.`);
      const isActive = subscription.status === "active" || subscription.status === "trialing";
      const periodEnd = Math.max(0, ...subscription.items.data.map(item => item.current_period_end || 0));
      const { error } = await admin.from("profiles").update({
        stripe_customer_id: String(subscription.customer),
        stripe_subscription_id: subscription.id,
        subscription_status: subscription.status,
        current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
        pro_active: isActive,
        stripe_event_created: event.created,
      }).eq("id", userId).lte("stripe_event_created", event.created);
      if (error) throw error;
    }
    return json(request, { received: true, eventId: event.id });
  } catch (error) {
    console.error("Stripe webhook processing failed:", error);
    return json(request, { error: "Webhook processing failed; Stripe can retry this event." }, 500);
  }
});
