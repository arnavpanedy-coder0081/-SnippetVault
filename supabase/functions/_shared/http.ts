const localOrigins = new Set([
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

export function corsHeaders(request: Request) {
  const origin = request.headers.get("origin") || "";
  const configured = Deno.env.get("APP_URL") || "";
  let configuredOrigin = "";
  try { configuredOrigin = configured ? new URL(configured).origin : ""; } catch { /* invalid APP_URL disables cross-origin calls */ }
  const allowed = origin === configuredOrigin || localOrigins.has(origin);
  return {
    ...(allowed ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, stripe-signature",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Vary": "Origin",
  };
}

export function preflight(request: Request) {
  if (request.method !== "OPTIONS") return null;
  return new Response("ok", { headers: corsHeaders(request) });
}

export function json(request: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(request), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export function requiredEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

export async function authenticatedUser(request: Request) {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) throw new Error("Sign in to continue.");
  const { createClient } = await import("npm:@supabase/supabase-js@2.120.0");
  const client = createClient(requiredEnv("SUPABASE_URL"), Deno.env.get("SUPABASE_ANON_KEY") || requiredEnv("SUPABASE_PUBLISHABLE_KEY"), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error("Your sign-in session has expired. Sign in again.");
  return { client, user: data.user };
}
