const config = window.SNIPPETVAULT_CONFIG || {};
const client = window.supabase?.createClient && config.url && config.publishableKey
  ? window.supabase.createClient(config.url, config.publishableKey)
  : null;
const button = document.querySelector("#plan-action");
const message = document.querySelector("#plan-message");
const price = document.querySelector("#plan-price");
const setMessage = (text, error = false) => { message.textContent = text; message.classList.toggle("is-error", error); };

if (!client) {
  button.disabled = true;
  setMessage("Configure Supabase and Stripe before enabling subscriptions.", true);
}

async function loadPlan() {
  if (!client) return;
  const { data: sessionData } = await client.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) {
    button.textContent = "Sign in to continue";
    return;
  }
  const { data: profile } = await client.from("profiles").select("pro_active, subscription_status").eq("id", user.id).maybeSingle();
  if (profile?.pro_active) {
    button.textContent = "Manage subscription";
    price.textContent = "Vault Pro is active";
  } else {
    button.textContent = "Subscribe securely";
  }
  const { data: priceData, error } = await client.functions.invoke("billing-price");
  if (!error && priceData?.active) {
    const amount = new Intl.NumberFormat(undefined, { style: "currency", currency: priceData.currency.toUpperCase() }).format(priceData.unitAmount / 100);
    price.textContent = `${amount} / ${priceData.interval}`;
  }
}

button.addEventListener("click", async () => {
  if (!client) return;
  button.disabled = true;
  setMessage("Preparing secure checkout…");
  try {
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) { window.location.assign(`login.html?next=${encodeURIComponent(new URL("upgrade.html", location.href).pathname)}`); return; }
    const { data: profile } = await client.from("profiles").select("pro_active").eq("id", user.id).maybeSingle();
    const functionName = profile?.pro_active ? "billing-portal" : "create-checkout-session";
    const { data, error } = await client.functions.invoke(functionName);
    if (error) throw error;
    if (!data?.url || !data.url.startsWith("https://")) throw new Error("The billing service returned an invalid destination.");
    window.location.assign(data.url);
  } catch (error) {
    setMessage(error.message || "Billing is unavailable right now.", true);
    button.disabled = false;
  }
});

loadPlan().catch(error => setMessage(error.message || "Could not load your plan.", true));
