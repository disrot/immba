export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

export const adminClient = async () => {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.49.4");
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) throw new Error("Supabase service role is not configured");
  return createClient(url, key, { auth: { persistSession: false } });
};

export const userClient = async (authorization: string) => {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.49.4");
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!url || !key) throw new Error("Supabase anon key is not configured");
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
};

const same = (left: string, right: string) => {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
};

export const requireCron = (req: Request) => {
  const secret = Deno.env.get("CRON_SECRET") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const offered = req.headers.get("x-cron-secret") || "";
  const bearer = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const cronOk = Boolean(secret) && same(offered, secret);
  const serviceOk = Boolean(service) && same(bearer, service);
  if (!cronOk && !serviceOk) return json({ error: "Forbidden" }, 403);
  return null;
};

export const requireOffice = async (req: Request) => {
  const supabase = await adminClient();
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data } = await supabase.auth.getUser(token);
  if (!data.user) return { error: json({ error: "Sign in required" }, 401) };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  if (!profile || (profile.role !== "admin" && profile.role !== "super_admin")) {
    return { error: json({ error: "Forbidden" }, 403) };
  }
  return { supabase, user: data.user, role: profile.role as string };
};
