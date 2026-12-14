const config = window.SNIPPETVAULT_CONFIG || {};
const client = window.supabase?.createClient && config.url && config.publishableKey
  ? window.supabase.createClient(config.url, config.publishableKey)
  : null;
const form = document.querySelector("#auth-form");
const message = document.querySelector("#auth-message");
const setupNotice = document.querySelector("#auth-setup-notice");
const submitButton = document.querySelector("#auth-submit");
let mode = "login";

if (!client) {
  setupNotice.classList.remove("hidden");
  form.querySelectorAll("input, button").forEach(control => { control.disabled = true; });
  message.textContent = "Set the Supabase project URL and publishable key in supabase-config.js to enable accounts.";
}

function setMessage(text, error = false) {
  message.textContent = text;
  message.classList.toggle("is-error", error);
}

function setMode(nextMode) {
  mode = nextMode;
  document.querySelectorAll("[data-auth-mode]").forEach(tab => {
    const selected = tab.dataset.authMode === mode;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
  document.querySelector("#account-title").innerHTML = `${mode === "login" ? "Welcome back" : "Create your account"}<span class="heading-period">.</span>`;
  submitButton.textContent = mode === "login" ? "Sign in securely" : "Create account";
  document.querySelector("#auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  document.querySelector("#forgot-password").hidden = mode !== "login";
  setMessage("");
}

if (new URLSearchParams(location.search).get("recovery") === "1") {
  mode = "recovery";
  document.querySelector(".auth-tabs").hidden = true;
  document.querySelector("#account-title").textContent = "Choose a new password";
  document.querySelector("#auth-password").autocomplete = "new-password";
  document.querySelector("#forgot-password").hidden = true;
  submitButton.textContent = "Save new password";
}

document.querySelectorAll("[data-auth-mode]").forEach(tab => tab.addEventListener("click", () => setMode(tab.dataset.authMode)));
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!client) return;
  submitButton.disabled = true;
  setMessage(mode === "login" ? "Signing in…" : "Creating your account…");
  const email = document.querySelector("#auth-email").value.trim().toLowerCase();
  const password = document.querySelector("#auth-password").value;
  try {
    if (mode === "recovery") {
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      setMessage("Password updated. Returning to your library…");
      setTimeout(() => window.location.assign(new URL("index.html", location.href)), 900);
    } else if (mode === "signup") {
      const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: new URL("login.html", location.href).href } });
      if (error) throw error;
      if (!data.session) setMessage("Check your inbox to confirm your email, then sign in here.");
      else window.location.assign(new URL("index.html", location.href));
    } else {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const candidate = new URLSearchParams(location.search).get("next");
      const fallback = new URL("index.html", location.href);
      let destination = fallback;
      if (candidate) {
        try {
          const parsed = new URL(candidate, location.href);
          if (parsed.origin === location.origin) destination = parsed;
        } catch { /* use the library URL */ }
      }
      window.location.assign(destination.href);
    }
  } catch (error) {
    setMessage(error.message || "Sign-in could not be completed.", true);
  } finally { submitButton.disabled = false; }
});

document.querySelector("#forgot-password").addEventListener("click", async () => {
  if (!client) return;
  const email = document.querySelector("#auth-email").value.trim().toLowerCase();
  if (!email) { setMessage("Enter your email address first.", true); return; }
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: new URL("login.html?recovery=1", location.href).href });
  setMessage(error ? error.message : "If that address has an account, a recovery email is on its way.", Boolean(error));
});

if (client) client.auth.getSession().then(({ data }) => {
  if (data.session && new URLSearchParams(location.search).get("recovery") !== "1") { setMessage(`Signed in as ${data.session.user.email}. Opening your library…`); window.location.replace(new URL("index.html", location.href)); }
});
